import { LocalNotifications } from '@capacitor/local-notifications';
import type { Emi, Lent, Reminder } from './types';
import {
  fmtMoney,
  lentBalance,
  monthKey,
  nextDebitIso,
} from './utils';

const DAY_MS = 86_400_000;

/** Reschedule all app reminders: upcoming EMI debits and
    lend/borrow follow-up ping points (same 15d/180d cadence as
    the dashboard). Called whenever the underlying data changes;
    it cancels the pending batch and schedules a fresh one.
    Silently no-ops where notifications aren't available or the
    user declined permission. */
export async function scheduleReminders(
  emis: Emi[],
  lents: Lent[],
  currency: string,
  reminders: Reminder[] = [],
  digestBody?: string
) {
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      // ask once — if declined before, stay quiet forever
      if (localStorage.getItem('mybudget-notif-asked')) return;
      localStorage.setItem('mybudget-notif-asked', '1');
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }

    const items: { id: number; title: string; body: string; at: Date }[] =
      [];
    let id = 1;

    // EMI debits — notify on the morning of the debit day
    for (const e of emis) {
      const day = new Date(e.date + 'T00:00:00').getDate();
      const nxt = nextDebitIso(day);
      if (e.paidMonths?.includes(monthKey(nxt))) continue;
      if (e.endDate && nxt > e.endDate) continue;
      const [y, m, d] = nxt.split('-').map(Number);
      const at = new Date(y, m - 1, d, 9, 0, 0);
      if (at.getTime() <= Date.now()) continue; // past/overdue — app nags in-app
      items.push({
        id: id++,
        title: `${e.name} EMI`,
        body: `${fmtMoney(e.amount, currency)} debits today — mark it paid.`,
        at,
      });
    }

    // lend/borrow follow-ups — next ping point (15d friendly /
    // 180d interest), skipping snoozed cycles
    for (const l of lents) {
      const pending = lentBalance(l);
      if (pending <= 0) continue;
      const days = Math.floor(
        (Date.now() - new Date(l.date + 'T00:00:00').getTime()) / DAY_MS
      );
      const period = (l.rate ?? 0) > 0 ? 180 : 15;
      const dueCycle = Math.max(1, Math.floor(days / period));
      const target =
        (l.snoozeCycle ?? 0) >= dueCycle ? dueCycle + 1 : dueCycle;
      const ping = new Date(
        new Date(l.date + 'T00:00:00').getTime() + target * period * DAY_MS
      );
      const at = new Date(
        ping.getFullYear(),
        ping.getMonth(),
        ping.getDate(),
        9,
        0,
        0
      );
      if (at.getTime() <= Date.now()) continue;
      items.push({
        id: id++,
        title: l.borrowed ? `Repay ${l.person}` : `${l.person} follow-up`,
        body: `${fmtMoney(pending, currency)} still pending — time to check in.`,
        at,
      });
    }

    // user reminders — morning of the chosen date
    for (const r of reminders) {
      const [y, m, d] = r.date.split('-').map(Number);
      const at = new Date(y, m - 1, d, 9, 0, 0);
      if (at.getTime() <= Date.now()) continue;
      items.push({ id: id++, title: 'Reminder', body: r.note, at });
    }

    // weekly digest — next Sunday at 6pm
    {
      const now = new Date();
      const at = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        18,
        0,
        0
      );
      at.setDate(at.getDate() + ((7 - at.getDay()) % 7));
      if (at.getTime() <= now.getTime())
        at.setDate(at.getDate() + 7);
      items.push({
        id: id++,
        title: 'Weekly summary',
        body:
          digestBody ?? 'Open My Budget to see how the week went.',
        at,
      });
    }

    const pend = await LocalNotifications.getPending();
    if (pend.notifications.length)
      await LocalNotifications.cancel({
        notifications: pend.notifications.map((n) => ({ id: n.id })),
      });
    items.sort((a, b) => a.at.getTime() - b.at.getTime());
    await LocalNotifications.schedule({
      notifications: items.slice(0, 40).map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        schedule: { at: n.at },
      })),
    });
  } catch {
    /* notifications unavailable (web/dev) or denied */
  }
}
