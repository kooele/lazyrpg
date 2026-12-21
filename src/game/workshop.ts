// The Workshop (Outer City): builds the party a carriage, then betters its speed and its cargo a step at a time
// (guild.json workshop). Orders are paid up front, one at a time for each part, and all are worked on every day.
import { GUILD, type CarriageStep, type WorkshopJob } from '../data/guild';
import type { Carriage, GameState, WorkshopOrder, WorkshopPart } from '../data/types';
import { newId } from './character';

const W = GUILD.workshop;

/** What a carriage gives: the % faster the party travels, and the kg of cargo capacity it adds (nothing without one). */
export function carriageBonus(c: Carriage | undefined): { speed: number; cargo: number } {
  if (!c) return { speed: 0, cargo: 0 };
  const of = (part: 'speed' | 'cargo') => (c[part] > 0 ? W[part][Math.min(c[part], W[part].length) - 1].bonus : W.carriage[part]);
  return { speed: of('speed'), cargo: of('cargo') };
}

/** The carriage the party has with it: the one it set out with, or (in the city) its carriage as it is. */
export const carriageAtHand = (state: GameState): Carriage | undefined => (state.travel ? state.travel.carriage : state.carriage);

/** The next work on a part: building the carriage, or the next step up. Null when there's none (built, no carriage yet, or at its best). */
export function nextJob(state: GameState, part: WorkshopPart): WorkshopJob | CarriageStep | null {
  if (part === 'carriage') return state.carriage ? null : W.carriage;
  return state.carriage ? W[part][state.carriage[part]] ?? null : null;
}

/** "+100% Travel Speed": what a part gives at a bonus. */
export const bonusText = (part: 'speed' | 'cargo', bonus: number) => (part === 'speed' ? `+${bonus}% Travel Speed` : `+${bonus} kg Cargo Capacity`);

/** What the next work on a part is called ("Carriage", "+100% Travel Speed"). */
export function jobName(state: GameState, part: WorkshopPart): string {
  if (part === 'carriage') return 'Carriage';
  const job = nextJob(state, part);
  return bonusText(part, job && 'bonus' in job ? job.bonus : carriageBonus(state.carriage)[part]);
}

export const orderOn = (state: GameState, part: WorkshopPart): WorkshopOrder | undefined => state.workshopOrders.find((o) => o.part === part);

/** Why the next work on a part can't be ordered now (null if it can). */
export function workBlock(state: GameState, part: WorkshopPart, rush = false): string | null {
  if (part !== 'carriage' && !state.carriage) return 'The party has no carriage yet.';
  const job = nextJob(state, part);
  if (!job) return part === 'carriage' ? 'The party already has a carriage.' : 'The Workshop can\'t make it any better.';
  if (orderOn(state, part)) return 'The Workshop is already working on that.';
  if (state.gold < job.price) return `Not enough gold (${job.price} needed).`;
  if (rush && state.renown < job.rush.renown) return `Not enough renown (${job.rush.renown} needed).`;
  return null;
}

/** Order the next work on a part (gold paid now; a rush order its renown too). Returns an error or null. */
export function orderWork(state: GameState, part: WorkshopPart, rush = false): string | null {
  const err = workBlock(state, part, rush);
  if (err) return err;
  const job = nextJob(state, part)!;
  state.gold -= job.price;
  if (rush) state.renown -= job.rush.renown;
  state.workshopOrders.push({ id: newId('o'), part, worked: 0, paid: job.price, day: state.day, ...(rush ? { rush: job.rush.renown } : {}) });
  return null;
}

/** Days of work an order needs in all (fewer for a rush order). */
export function workDays(state: GameState, o: WorkshopOrder): number {
  const job = nextJob(state, o.part);
  return !job ? 1 : o.rush ? job.rush.days : job.days;
}

/** Days until an order is done (at least one: work is done at the start of a day). */
export const workLeft = (state: GameState, o: WorkshopOrder) => Math.max(1, workDays(state, o) - o.worked);

/** Why an order can't be rushed now (null if it can). */
export function rushWorkBlock(state: GameState, id: string): string | null {
  const o = state.workshopOrders.find((x) => x.id === id);
  const job = o && nextJob(state, o.part);
  if (!o || !job) return 'No such order.';
  if (o.rush) return 'That order is already rushed.';
  if (state.renown < job.rush.renown) return `Not enough renown (${job.rush.renown} needed).`;
  return null;
}

/** Rush an order already placed: pay its renown; it then needs only the rush days in all (counting what's done). Returns an error or null. */
export function rushWork(state: GameState, id: string): string | null {
  const err = rushWorkBlock(state, id);
  if (err) return err;
  const o = state.workshopOrders.find((x) => x.id === id)!;
  o.rush = nextJob(state, o.part)!.rush.renown;
  state.renown -= o.rush;
  return null;
}

/** Cancel an order the Workshop hasn't started (full refund: the gold, and a rush order's renown). Returns an error or null. */
export function cancelWork(state: GameState, id: string): string | null {
  const o = state.workshopOrders.find((x) => x.id === id);
  if (!o) return 'No such order.';
  if (o.worked > 0) return 'The Workshop has already started on it.';
  state.workshopOrders = state.workshopOrders.filter((x) => x !== o);
  state.gold += o.paid;
  state.renown += o.rush ?? 0;
  return null;
}

/** A day of work at the Workshop (run at the start of each day): finished work goes on the party's carriage. Returns messages. */
export function workshopDay(state: GameState): string[] {
  const out: string[] = [];
  for (const o of [...state.workshopOrders]) {
    o.worked += 1;
    if (o.worked < workDays(state, o)) continue;
    state.workshopOrders = state.workshopOrders.filter((x) => x !== o);
    if (!nextJob(state, o.part)) continue;
    const name = jobName(state, o.part);
    if (o.part === 'carriage') {
      state.carriage = { speed: 0, cargo: 0 };
      const b = carriageBonus(state.carriage);
      out.push(`The Workshop finished your carriage: ${bonusText('speed', b.speed)} and ${bonusText('cargo', b.cargo)}${state.travel ? ', from the next time the party sets out' : ''}.`);
    } else {
      state.carriage![o.part] += 1;
      out.push(`The Workshop finished the work on your carriage: ${name}${state.travel ? ', from the next time the party sets out' : ''}.`);
    }
  }
  return out;
}
