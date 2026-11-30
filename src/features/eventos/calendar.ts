/**
 * Calendário mensal da Agenda. Tudo em datas "AAAA-MM-DD" no horário de
 * Brasília; a semana começa no domingo, como no Google Agenda em português.
 */
import { toLocalInput } from "./time";

export type MonthRef = { year: number; month: number }; // month: 1 a 12

const pad = (n: number) => String(n).padStart(2, "0");
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;
export const WEEKDAYS = [
  { short: "Dom", long: "domingo" },
  { short: "Seg", long: "segunda-feira" },
  { short: "Ter", long: "terça-feira" },
  { short: "Qua", long: "quarta-feira" },
  { short: "Qui", long: "quinta-feira" },
  { short: "Sex", long: "sexta-feira" },
  { short: "Sáb", long: "sábado" },
] as const;

/** "2026-11" do endereço; inválido ou ausente cai no mês de `today`. */
export function parseMonth(value: string | string[] | undefined, today: string): MonthRef {
  const text = Array.isArray(value) ? value[0] : value;
  const match = text?.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12) return { year, month };
  }
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

export const monthKey = ({ year, month }: MonthRef) => `${year}-${pad(month)}`;

export function shiftMonth({ year, month }: MonthRef, delta: number): MonthRef {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** "novembro de 2026" */
export function monthLabel({ year, month }: MonthRef): string {
  return `${MONTH_NAMES[month - 1]} de ${year}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Dia da semana (0 = domingo) de uma data. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * Semanas que aparecem na grade: do domingo antes do dia 1 ao sábado depois do
 * último dia (4 a 6 semanas).
 */
export function monthWeeks(ref: MonthRef): string[][] {
  const first = `${ref.year}-${pad(ref.month)}-01`;
  const last = addDays(`${monthKey(shiftMonth(ref, 1))}-01`, -1);
  let day = addDays(first, -weekday(first));
  const weeks: string[][] = [];
  while (day <= last) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** Dias (em Brasília) que um evento ocupa, do início ao fim. Limite de 62 dias. */
export function eventDays(startsAt: string, endsAt: string | null): string[] {
  const start = toLocalInput(startsAt).slice(0, 10);
  if (!endsAt) return [start];
  // Termina exatamente à meia-noite? Não ocupa o dia seguinte.
  const endLocal = toLocalInput(new Date(new Date(endsAt).getTime() - 1).toISOString()).slice(0, 10);
  const end = endLocal < start ? start : endLocal;
  const days: string[] = [];
  for (let day = start; day <= end && days.length < 62; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Aniversário (dia/mês) cai nesta data? 29/02 aparece em 28/02 nos anos comuns. */
export function isBirthdayOn(birth: { day: number; month: number }, date: string): boolean {
  const year = Number(date.slice(0, 4));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = birth.month === 2 && birth.day === 29 && !leap ? 28 : birth.day;
  return date === `${year}-${pad(birth.month)}-${pad(day)}`;
}

/** "29 de novembro de 2026, domingo" (rótulo acessível de cada dia). */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} de ${MONTH_NAMES[(m ?? 1) - 1]} de ${y}, ${WEEKDAYS[weekday(date)]?.long ?? ""}`;
}
