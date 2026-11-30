import { describe, expect, it } from "vitest";

import {
  dayLabel,
  eventDays,
  isBirthdayOn,
  monthKey,
  monthLabel,
  monthWeeks,
  parseMonth,
  shiftMonth,
} from "@/features/eventos/calendar";

describe("calendário da agenda", () => {
  it("lê o mês do endereço ou cai no mês atual", () => {
    expect(parseMonth("2027-02", "2026-11-29")).toEqual({ year: 2027, month: 2 });
    expect(parseMonth("2027-13", "2026-11-29")).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("abc", "2026-11-29")).toEqual({ year: 2026, month: 11 });
    expect(parseMonth(undefined, "2026-11-29")).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("1800-01", "2026-11-29")).toEqual({ year: 2026, month: 11 });
  });

  it("anda entre meses atravessando o ano", () => {
    expect(monthKey(shiftMonth({ year: 2026, month: 12 }, 1))).toBe("2027-01");
    expect(monthKey(shiftMonth({ year: 2026, month: 1 }, -1))).toBe("2025-12");
    expect(monthLabel({ year: 2026, month: 3 })).toBe("março de 2026");
  });

  it("monta a grade de domingo a sábado", () => {
    const weeks = monthWeeks({ year: 2026, month: 11 });
    expect(weeks[0]?.[0]).toBe("2026-11-01"); // 1/11/2026 é domingo
    expect(weeks.at(-1)?.at(-1)).toBe("2026-12-05");
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    const feb = monthWeeks({ year: 2026, month: 2 }); // começa no domingo, 28 dias
    expect(feb.length).toBe(4);
    const aug = monthWeeks({ year: 2026, month: 8 }); // sábado dia 1
    expect(aug.length).toBe(6);
    expect(aug[0]?.[0]).toBe("2026-07-26");
  });

  it("calcula os dias de um evento no horário de Brasília", () => {
    expect(eventDays("2026-11-14T22:00:00.000Z", null)).toEqual(["2026-11-14"]); // 19h
    expect(eventDays("2026-11-15T02:00:00.000Z", null)).toEqual(["2026-11-14"]); // 23h
    expect(eventDays("2026-11-14T22:00:00.000Z", "2026-11-15T05:00:00.000Z")).toEqual(["2026-11-14", "2026-11-15"]);
    expect(eventDays("2026-11-14T22:00:00.000Z", "2026-11-15T03:00:00.000Z")).toEqual(["2026-11-14"]); // até meia-noite
    expect(eventDays("2026-11-01T12:00:00.000Z", "2027-06-01T12:00:00.000Z").length).toBe(62);
  });

  it("encaixa aniversários, inclusive 29 de fevereiro", () => {
    expect(isBirthdayOn({ day: 29, month: 11 }, "2026-11-29")).toBe(true);
    expect(isBirthdayOn({ day: 29, month: 2 }, "2026-02-28")).toBe(true);
    expect(isBirthdayOn({ day: 29, month: 2 }, "2028-02-29")).toBe(true);
    expect(isBirthdayOn({ day: 29, month: 2 }, "2028-02-28")).toBe(false);
  });

  it("descreve o dia por extenso", () => {
    expect(dayLabel("2026-11-29")).toBe("29 de novembro de 2026, domingo");
  });
});
