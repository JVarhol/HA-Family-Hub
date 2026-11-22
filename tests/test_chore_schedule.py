"""Calendar regressions against the real engine, with only HA's clock/bus stubbed.

Run: python3 -B -m unittest discover -s tests -v
No Home Assistant installation, network, or production data required.
"""
import asyncio
import ast
import __future__
import logging
import json
import os
import tempfile
import importlib
import sys
import types
import unittest
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from unittest.mock import patch, AsyncMock

ROOT = Path(__file__).resolve().parents[1] / 'custom_components' / 'family_hub'
# Load the real package modules without executing the integration's HA setup.
pkg = types.ModuleType('_fh_schedule_tests')
pkg.__path__ = [str(ROOT)]
sys.modules[pkg.__name__] = pkg
ha = types.ModuleType('homeassistant')
core = types.ModuleType('homeassistant.core')
core.HomeAssistant = object
entries = types.ModuleType('homeassistant.config_entries')
entries.ConfigEntry = object
util = types.ModuleType('homeassistant.util')
dt = types.ModuleType('homeassistant.util.dt')
PARIS = ZoneInfo('Europe/Paris')
dt.utcnow = lambda: datetime.now(timezone.utc)
dt.parse_datetime = lambda s: datetime.fromisoformat(s)
dt.get_default_time_zone = lambda: PARIS
dt.as_local = lambda value: value.astimezone(PARIS)
util.dt = dt
with patch.dict(sys.modules, {'homeassistant': ha, 'homeassistant.core': core,
                             'homeassistant.config_entries': entries,
                             'homeassistant.util': util, 'homeassistant.util.dt': dt}):
    engine = importlib.import_module(pkg.__name__ + '.chore_engine')
    reward_engine = importlib.import_module(pkg.__name__ + '.reward_engine')
# Keep only the real isolated package modules after removing the HA import stubs.
sys.modules.update({module.__name__: module for module in (engine, reward_engine, engine.timer_engine)})


def at(s):
    value = datetime.fromisoformat(s)
    return (value if value.tzinfo else value.replace(tzinfo=PARIS)).astimezone(timezone.utc)


def adapter_functions(filename, names, **context):
    """Execute selected real adapter functions with simulated HA IO, no full HA import."""
    module = ast.parse((ROOT / filename).read_text())
    nodes = [node for node in module.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in names]
    for node in nodes:
        node.decorator_list = []
    namespace = {**vars(importlib.import_module(pkg.__name__ + '.const')), 'chore_engine': engine,
                 'dt_util': dt, 'timedelta': timedelta, '_LOGGER': logging.getLogger(__name__),
                 '__package__': pkg.__name__, **context}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), filename, 'exec',
                 flags=__future__.annotations.compiler_flag), namespace)
    return namespace


class ScheduleTests(unittest.TestCase):
    def setUp(self):
        self.now = at('2026-11-23T09:00')  # Monday
        self.clock = patch.object(dt, 'utcnow', lambda: self.now)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.chores, self.rewards, self.events = {}, {}, []
        self.hass = types.SimpleNamespace(bus=types.SimpleNamespace(async_fire=lambda kind, payload: self.events.append(payload.copy())))
        engine._AWAY_CHECK = None

    def create(self, **fields):
        return engine.create_chore(self.chores, self.hass, {'title': 'Test', 'assigned_to': 'alice', **fields})

    def sweep(self, when):
        self.now = at(when)
        return engine.sweep_due_recurrences(self.chores, self.hass, now=self.now, rewards=self.rewards)

    def complete(self, chore):
        return engine.complete_chore(self.chores, self.rewards, self.hass, chore['id'], 'alice')

    def approve(self, chore):
        return engine.approve_chore(self.chores, self.rewards, self.hass, chore['id'], 'parent')

    def test_one_off_immediate_without_deadline(self):
        c = self.create()
        self.assertEqual(c['status'], 'open')
        self.assertIsNone(c['due_date'])
        self.assertIsNone(c['expires_at'])
        self.assertFalse(engine.sweep_overdue_chores(self.chores, self.rewards, self.hass, self.now + timedelta(days=3)))

    def test_future_creation_and_early_actions(self):
        c = self.create(available_at='2026-11-24T10:00')
        self.assertEqual(c['status'], 'scheduled')
        for action in (lambda: self.complete(c), lambda: engine.claim_chore(self.chores, self.hass, c['id'], 'alice')):
            with self.assertRaises(engine.ChoreError): action()
        self.sweep('2026-11-24T09:59')
        self.assertEqual(c['status'], 'scheduled')
        self.sweep('2026-11-24T10:00')
        self.assertEqual(c['status'], 'open')

    def test_recurrent_midnight_and_explicit_hour(self):
        for hour in ('00:00', '09:00'):
            with self.subTest(hour=hour):
                c = self.create(recur_type='weekdays', recur_weekdays=[5], recur_available_time=hour)
                self.assertEqual(at(c['available_at']), at('2026-11-28T' + hour))
                self.assertEqual(c['status'], 'scheduled')
                self.sweep('2026-11-28T' + hour)
                self.assertEqual(c['status'], 'open')
                self.now = at('2026-11-23T09:00')

    def test_deadlines_one_two_twelve_forty_eight_hours(self):
        for minutes in (1, 120, 720, 2880):
            with self.subTest(minutes=minutes):
                c = self.create(recur_due_offset_minutes=minutes)
                self.assertEqual(at(c['due_date']), self.now + timedelta(minutes=minutes))
                self.assertIsNone(c['expires_at'])

    def test_penalty_once_including_after_edit(self):
        c = self.create(recur_due_offset_minutes=120, overdue_penalty=3)
        self.now += timedelta(hours=3)
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        engine.update_chore(self.chores, c['id'], {'overdue_penalty': 4, 'recur_due_offset_minutes': 120})
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), -3)
        self.assertEqual(len(self.rewards['ledger']), 1)

    def test_expiration_without_deadline_deletes_one_off(self):
        c = self.create(expiration_minutes=120, star_value=5)
        self.sweep('2026-11-23T11:00')
        self.assertEqual(c['status'], 'expired')
        self.assertNotIn(c['id'], self.chores)
        self.assertFalse(self.rewards)
        self.assertFalse(self.sweep('2026-11-23T12:00'))

    def test_explicit_expiration_before_next_recurrence(self):
        c = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=600)
        self.sweep('2026-11-23T10:00')
        self.assertEqual(c['status'], 'expired')
        self.sweep('2026-11-24T00:00')
        self.assertEqual(c['status'], 'open')

    def test_next_recurrence_finalizes_open_then_reopens(self):
        c = self.create(recur_type='interval', recur_interval_days=1)
        c['in_progress'] = True
        original_record = c
        self.sweep('2026-11-24T00:00')
        self.assertEqual(c['status'], 'open')
        self.assertFalse(c['in_progress'])
        self.assertIs(self.chores[c['id']], original_record)
        self.assertEqual(at(c['available_at']), self.now)

    def test_pending_autoapproval_once_at_next_recurrence(self):
        c = self.create(recur_type='interval', recur_interval_days=1, star_value=5,
                        expiration_minutes=660, recur_due_offset_minutes=600)
        self.complete(c)
        self.sweep('2026-11-23T11:00')
        self.assertEqual(c['status'], 'pending_verification')
        self.sweep('2026-11-24T00:00')
        self.assertEqual(c['status'], 'open')
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 5)
        self.assertEqual(c['streak_count'], 1)
        self.sweep('2026-11-24T00:01')
        self.assertEqual(len(self.rewards['ledger']), 1)

    def test_late_approval_does_not_reanchor_three_day_interval(self):
        c = self.create(recur_type='interval', recur_interval_days=3)
        self.complete(c)
        self.now = at('2026-11-25T19:00')
        self.approve(c)
        self.assertEqual(at(c['recur_next_due']), at('2026-11-26T00:00'))
        self.sweep('2026-11-26T00:00')
        self.assertEqual(at(c['recur_next_due']), at('2026-11-29T00:00'))

    def test_downtime_skips_unoffered_occurrences_and_penalties(self):
        c = self.create(recur_type='interval', recur_interval_days=1, recur_available_time='09:00', recur_due_offset_minutes=60, overdue_penalty=2)
        self.sweep('2026-12-03T09:00')
        self.assertEqual(at(c['available_at']), at('2026-12-03T09:00'))
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), -2)  # Only original, actually offered.
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        self.assertEqual(len(self.rewards['ledger']), 1)
        self.assertFalse(self.sweep('2026-12-03T09:00'))

    def test_downtime_latest_already_expired_waits(self):
        self.now = at('2026-11-23T00:00')
        c = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=60)
        self.sweep('2026-12-03T09:00')
        self.assertEqual(c['status'], 'expired')
        self.assertEqual(at(c['recur_next_due']), at('2026-12-04T00:00'))

    def test_pending_during_downtime_earns_only_original_reward(self):
        c = self.create(recur_type='interval', recur_interval_days=1, star_value=5)
        self.complete(c)
        self.sweep('2026-12-03T09:00')
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 5)

    def test_local_weekday_near_utc_midnight(self):
        self.now = at('2026-11-21T00:30')
        c = self.create(recur_type='weekdays', recur_weekdays=[5])
        self.assertEqual(at(c['available_at']), at('2026-11-21T00:00'))
        self.assertEqual(at(c['recur_next_due']), at('2026-11-28T00:00'))

    def test_dst_calendar_hour_and_elapsed_duration(self):
        for date in ('2026-03-28', '2026-10-24'):
            with self.subTest(date=date):
                self.now = at(date + 'T09:00')
                c = self.create(recur_type='interval', recur_interval_days=1, recur_available_time='09:00', recur_due_offset_minutes=2880)
                nxt = at(c['recur_next_due'])
                self.assertEqual(dt.as_local(nxt).hour, 9)
                self.assertNotEqual(nxt - at(c['available_at']), timedelta(days=1))
                self.assertEqual(at(c['due_date']) - at(c['available_at']), timedelta(hours=48))

    def test_dst_nonexistent_and_ambiguous_times_once(self):
        self.assertEqual(dt.as_local(engine._calendar_at(datetime(2026, 3, 29).date(), '02:30')).hour, 3)
        folded = engine._calendar_at(datetime(2026, 10, 25).date(), '02:30')
        self.assertEqual(folded, at('2026-10-25T02:30+02:00'))
        self.now = at('2026-10-24T09:00')
        c = self.create(recur_type='interval', recur_interval_days=1, recur_available_time='02:30')
        after = engine._calendar_occurrence(c, folded)
        self.assertEqual(dt.as_local(after).day, 26)
        # Spring's imaginary hour must not shift all subsequent days to 03:30.
        self.now = at('2026-03-28T09:00')
        c = self.create(recur_type='interval', recur_interval_days=1, recur_available_time='02:30')
        self.assertEqual(dt.as_local(engine._calendar_occurrence(c, at('2026-03-29T04:00'))).hour, 2)

    def test_monthly_interval_keeps_original_day_31(self):
        self.now = at('2026-01-31T09:00')
        c = self.create(recur_type='interval', recur_interval_days=1, recur_interval_unit='months')
        feb = at(c['recur_next_due'])
        self.assertEqual(dt.as_local(feb).day, 28)
        march = engine._calendar_occurrence(c, feb)
        self.assertEqual(dt.as_local(march).day, 31)

    def test_monthly_nth_and_last(self):
        c = self.create(recur_type='monthly_nth', recur_month_nth=1, recur_weekdays=[5], recur_available_time='09:00')
        self.assertEqual(at(c['available_at']), at('2026-12-05T09:00'))
        c = self.create(recur_type='monthly_nth', recur_month_nth=-1, recur_weekdays=[5])
        self.assertEqual(at(c['available_at']), at('2026-11-28T00:00'))

    def test_sensor_reset_preserves_calendar_and_uses_sensor_availability(self):
        c = self.create(recur_type='interval', recur_interval_days=3, recur_due_offset_minutes=120)
        anchor = c['recur_anchor']
        self.complete(c)
        self.approve(c)
        self.now = at('2026-11-24T14:00')
        engine.reset_recurring_chore(self.chores, self.hass, c['id'])
        self.assertEqual(at(c['available_at']), self.now)
        self.assertEqual(at(c['due_date']), self.now + timedelta(hours=2))
        self.assertEqual(c['recur_anchor'], anchor)
        self.assertEqual(at(c['recur_next_due']), at('2026-11-26T00:00'))
        self.complete(c)  # sensor-driven completion uses the same path

    def test_custom_duration_and_title_edit_preserve_phase(self):
        c = self.create(recur_type='interval', recur_interval_days=3, recur_due_offset_minutes=120, expiration_minutes=1234)
        self.sweep('2026-11-26T00:00')
        old = deepcopy(c)
        engine.update_chore(self.chores, c['id'], {'title': 'Changed', 'available_at': c['available_at'],
                            'recur_available_time': '00:00', 'recur_due_offset_minutes': 120, 'expiration_minutes': 1234})
        for key in ('recur_anchor', 'recur_next_due', 'available_at', 'due_date', 'expiration_minutes'):
            self.assertEqual(c[key], old[key], key)

    def test_invalid_edit_does_not_mutate_record(self):
        c = self.create()
        old = deepcopy(c)
        with self.assertRaises(engine.ChoreError):
            engine.update_chore(self.chores, c['id'], {'title': 'Lost', 'expiration_minutes': -1})
        self.assertEqual(c, old)

    def test_legacy_migration_preserves_active_data_and_is_idempotent(self):
        legacy = dict(id='old', title='Old', status='open', due_date='2026-11-23T19:00+01:00',
                      recur_type='interval', recur_interval_days=3, recur_due_offset_minutes=120,
                      assigned_to='alice', completed_at=None, created_at='2026-11-01T10:00+01:00')
        old = deepcopy(legacy)
        self.assertTrue(engine.migrate_chore(legacy, self.now))
        self.assertEqual(legacy['due_date'], old['due_date'])
        self.assertEqual(legacy['status'], 'open')
        self.assertFalse(engine.migrate_chore(legacy, self.now))
        self.assertEqual(dt.as_local(at(legacy['recur_anchor'])).date(), datetime(2026, 11, 23).date())

    def test_planning_matches_actual_dates_with_and_without_deadline(self):
        for delay in (None, 120, 2880):
            with self.subTest(delay=delay):
                self.chores = {}
                self.now = at('2026-11-23T09:00')
                c = self.create(recur_type='interval', recur_interval_days=3, recur_due_offset_minutes=delay)
                forecast = engine.project_schedule(self.chores, at('2026-11-23T00:00'), at('2026-12-01T00:00'), self.now)
                item = next(i for i in forecast['items'] if i['projected'])
                self.sweep(item['available_at'])
                self.assertEqual(c['due_date'], item['due_date'])
                self.assertEqual(c['available_at'], item['available_at'])

    def test_completion_at_boundary_refused_until_rollover(self):
        c = self.create(recur_type='interval', recur_interval_days=1)
        self.now = at('2026-11-24T00:00')
        with self.assertRaises(engine.ChoreError): self.complete(c)

    def test_rotation_quantities_and_approval_still_work(self):
        c = self.create(assignment_mode='auto_rotation', rotation_group=['alice', 'bob'],
                        quantity_total=2, star_value=5, no_approval_required=True,
                        recur_type='interval', recur_interval_days=1)
        self.complete(c)
        self.assertEqual(c['quantity_remaining'], 1)
        self.complete(c)
        self.assertEqual(c['status'], 'approved')
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 5)
        self.sweep('2026-11-24T00:00')
        self.assertEqual(c['assigned_to'], 'bob')
        self.assertEqual(c['quantity_remaining'], 2)

    def test_late_completion_cannot_avoid_penalty_between_polls(self):
        c = self.create(recur_due_offset_minutes=120, overdue_penalty=3, star_value=5)
        self.now += timedelta(hours=3)
        self.complete(c)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), -3)
        self.approve(c)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 2)
        self.assertEqual(c['streak_count'], 0)

    def test_no_deadline_never_penalizes_even_with_penalty_setting(self):
        c = self.create(overdue_penalty=3)
        self.now += timedelta(days=3)
        self.complete(c)
        self.assertFalse(self.rewards)

    def test_creation_does_not_charge_for_elapsed_unoffered_time(self):
        c = self.create(recur_type='interval', recur_interval_days=1, recur_due_offset_minutes=60, overdue_penalty=3)
        self.assertTrue(c['overdue_penalty_applied'])
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        self.assertFalse(self.rewards)

    def test_creation_of_already_expired_calendar_occurrence_waits(self):
        c = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=60)
        self.assertEqual(c['status'], 'expired')
        self.assertEqual(at(c['recur_next_due']), at('2026-11-24T00:00'))

    def test_expiration_before_deadline_is_rejected(self):
        with self.assertRaises(engine.ChoreError):
            self.create(recur_due_offset_minutes=720, expiration_minutes=120)
        self.assertFalse(self.chores)

    def test_next_recurrence_caps_explicit_expiration_and_deadline(self):
        self.now = at('2026-11-23T00:00')
        c = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=3000,
                        recur_due_offset_minutes=2880, overdue_penalty=3)
        self.sweep('2026-11-24T00:00')
        self.assertFalse(self.rewards)

    def test_unchanged_form_preserves_quantities_reminders_and_legacy_deadline(self):
        c = self.create(quantity_total=3, reminder_minutes=[60], recur_due_offset_minutes=120)
        self.complete(c)
        c['reminders_fired'] = [60]
        # A migrated record can have an absolute due date that differs from the new baseline.
        c['due_date'] = at('2026-11-25T19:00').isoformat()
        original_due = c['due_date']
        engine.update_chore(self.chores, c['id'], {'title': 'New title', 'quantity_total': 3,
                                                'reminder_minutes': [60], 'recur_due_offset_minutes': 120})
        self.assertEqual(c['quantity_remaining'], 2)
        self.assertEqual(c['reminders_fired'], [60])
        self.assertEqual(c['due_date'], original_due)

    def test_absence_rules_keep_penalty_exemptions(self):
        c = self.create(recur_due_offset_minutes=60, overdue_penalty=3)
        engine._AWAY_CHECK = lambda user, when: True
        self.now += timedelta(hours=2)
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        self.assertFalse(self.rewards)

    def test_absence_uses_availability_day_with_48_hour_deadline(self):
        self.now = at('2026-11-28T09:00')
        c = self.create(recur_type='weekdays', recur_weekdays=[5], recur_available_time='09:00', recur_due_offset_minutes=2880)
        engine._AWAY_CHECK = lambda user, when: dt.as_local(when).weekday() == 5
        self.assertEqual(engine.apply_away(c, self.now), 'skipped')
        self.assertEqual(c['status'], 'approved')

    def test_sensor_does_not_open_future_scheduled_task(self):
        c = self.create(available_at='2026-11-24T10:00')
        self.assertIsNone(engine.reset_recurring_chore(self.chores, self.hass, c['id']))
        self.assertEqual(c['status'], 'scheduled')

    def test_downtime_does_not_emit_available_for_unoffered_expired_occurrences(self):
        self.now = at('2026-11-23T00:00')
        c = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=60)
        self.events.clear()
        self.sweep('2026-12-03T09:00')
        self.assertFalse(any(e.get('event') == 'recurred' for e in self.events))
        self.assertEqual(c['status'], 'expired')

    def test_legacy_approved_migration_preserves_completion_before_rollover(self):
        c = self.create(recur_type='interval', recur_interval_days=1, star_value=5)
        self.complete(c)
        self.approve(c)
        del c['schedule_version']
        engine.migrate_chore(c, self.now)
        old_completed = c['completed_at']
        self.assertIsNotNone(old_completed)
        self.assertEqual(c['status'], 'approved')
        self.sweep('2026-11-24T00:00')
        self.assertIsNone(c['completed_at'])
        self.assertEqual(c['streak_count'], 1)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 5)

    def test_rollover_adapter_persists_stars_once(self):
        c = self.create(recur_type='interval', recur_interval_days=1, star_value=5)
        self.complete(c)
        self.now = at('2026-11-24T00:00')
        save_chores, save_rewards = AsyncMock(), AsyncMock()
        api = adapter_functions('chores_websocket_api.py', ['async_update_chore_schedule'],
                                _save_chores=save_chores, _save_rewards=save_rewards)
        data = {'chores': self.chores, 'rewards': self.rewards}
        asyncio.run(api['async_update_chore_schedule'](self.hass, data))
        asyncio.run(api['async_update_chore_schedule'](self.hass, data))
        self.assertEqual(save_chores.await_count, 1)
        self.assertEqual(save_rewards.await_count, 1)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 5)

    def test_pending_completion_adapter_persists_late_penalty(self):
        c = self.create(recur_due_offset_minutes=60, overdue_penalty=3)
        self.now += timedelta(hours=2)
        self.complete(c)
        save_rewards, notify = AsyncMock(), AsyncMock()
        api = adapter_functions('chores_websocket_api.py', ['_apply_chore_completion_effects'],
                                _save_chores=AsyncMock(), _save_rewards=save_rewards, _notify_chore_approved=notify)
        asyncio.run(api['_apply_chore_completion_effects'](self.hass, {'chores': self.chores, 'rewards': self.rewards}, c))
        self.assertEqual(save_rewards.await_count, 1)
        self.assertEqual(notify.await_count, 0)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), -3)

    def test_old_timer_cannot_complete_new_occurrence(self):
        c = self.create(recur_type='interval', recur_interval_days=1)
        timer = {'uid': 'timer', 'chore_id': c['id'], 'chore_available_at': c['available_at'], 'started_at': self.now.isoformat()}
        self.now = at('2026-11-24T00:00')
        effects, alarm = AsyncMock(), AsyncMock()
        api = adapter_functions('chores_websocket_api.py', ['async_update_chore_schedule', '_fire_chore_timer'],
                                _save_chores=AsyncMock(), _save_rewards=AsyncMock(), _log_timer_update=AsyncMock(),
                                _dispatch_timer_alarm=alarm, _apply_chore_completion_effects=effects)
        asyncio.run(api['_fire_chore_timer'](self.hass, {'chores': self.chores, 'rewards': self.rewards}, timer))
        self.assertEqual(c['status'], 'open')
        self.assertEqual(effects.await_count, 0)
        self.assertEqual(alarm.await_count, 0)

    def test_actual_entity_triggers_create_and_complete(self):
        c = self.create(recur_type='interval', recur_interval_days=3,
                        auto_create_trigger={'entity_id': 'sensor.dryer', 'to_state': 'off'},
                        auto_complete_trigger={'entity_id': 'sensor.door', 'to_state': 'open'})
        self.complete(c)
        self.approve(c)
        self.now = at('2026-11-24T12:00')
        data = {'chores': self.chores, 'rewards': self.rewards,
                'chores_store': types.SimpleNamespace(async_save=AsyncMock()),
                'rewards_store': types.SimpleNamespace(async_save=AsyncMock())}
        api = adapter_functions('chores_websocket_api.py', ['async_update_chore_schedule'],
                                _save_chores=AsyncMock(), _save_rewards=AsyncMock())
        handlers = adapter_functions('__init__.py', ['_sensor_trigger_matches', '_async_handle_chore_sensor_trigger'],
                                     chores_ws_api=types.SimpleNamespace(async_update_chore_schedule=api['async_update_chore_schedule']),
                                     chores_store=types.SimpleNamespace(backup_chores=AsyncMock(), backup_rewards=AsyncMock()))
        todo = types.ModuleType(pkg.__name__ + '.todo')
        todo.async_sync_person_chore_lists = AsyncMock()
        with patch.dict(sys.modules, {todo.__name__: todo}):
            asyncio.run(handlers['_async_handle_chore_sensor_trigger'](self.hass, data, 'sensor.dryer', 'on', 'off'))
            self.assertEqual(c['status'], 'open')
            self.assertEqual(at(c['recur_next_due']), at('2026-11-26T00:00'))
            asyncio.run(handlers['_async_handle_chore_sensor_trigger'](self.hass, data, 'sensor.door', 'closed', 'open'))
        self.assertEqual(c['status'], 'pending_verification')
        self.assertEqual(data['rewards_store'].async_save.await_count, 1)

    def test_existing_reminder_uses_computed_deadline_and_deduplicates(self):
        c = self.create(recur_due_offset_minutes=120, reminder_minutes=[60])
        self.now += timedelta(minutes=61)
        send = AsyncMock()
        self.hass.services = types.SimpleNamespace(async_call=send)
        poll = adapter_functions('__init__.py', ['_poll_chore_due_reminders'],
                                 _split_notify_target=lambda target: ('notify', 'test'),
                                 _notification_click_data=lambda entry: {})['_poll_chore_due_reminders']
        profiles = {'alice': {'notifyChoreDue': True, 'notifyTargets': ['notify.test']}}
        asyncio.run(poll(self.hass, None, self.chores, profiles))
        asyncio.run(poll(self.hass, None, self.chores, profiles))
        self.assertEqual(send.await_count, 1)
        self.assertEqual(c['reminders_fired'], [60])

    def test_store_migrates_and_persists_once(self):
        storage = types.ModuleType('homeassistant.helpers.storage')
        storage.Store = object
        modules = {'homeassistant': ha, 'homeassistant.core': core, 'homeassistant.config_entries': entries,
                   'homeassistant.helpers.storage': storage}
        with patch.dict(sys.modules, modules):
            stores = importlib.import_module(pkg.__name__ + '.store')
        data = {'legacy': {'id': 'legacy', 'status': 'open', 'due_date': None, 'created_at': self.now.isoformat()}}
        store = types.SimpleNamespace(async_load=AsyncMock(return_value=data), async_save=AsyncMock())
        asyncio.run(stores.async_load_chores(store))
        asyncio.run(stores.async_load_chores(store))
        self.assertEqual(store.async_save.await_count, 1)
        self.assertEqual(data['legacy']['status'], 'open')

    def test_saving_legacy_default_interval_unit_does_not_reanchor(self):
        c = self.create(recur_type='interval', recur_interval_days=3, recur_due_offset_minutes=120)
        self.sweep('2026-11-26T00:00')
        del c['recur_interval_unit']
        original = deepcopy(c)
        engine.update_chore(self.chores, c['id'], {'title': 'Retitled', 'recur_type': 'interval',
                            'recur_interval_days': 3, 'recur_interval_unit': 'days', 'recur_weekdays': [],
                            'recur_month_nth': None, 'recur_available_time': '00:00', 'recur_due_offset_minutes': 120})
        for key in ('recur_anchor', 'recur_next_due', 'due_date'):
            self.assertEqual(c[key], original[key])

    def test_two_week_interval_and_long_offline_jump(self):
        c = self.create(recur_type='interval', recur_interval_days=2, recur_interval_unit='weeks', recur_available_time='09:00')
        self.assertEqual(at(c['recur_next_due']), at('2026-12-07T09:00'))
        self.sweep('2027-01-12T12:00')
        self.assertEqual(at(c['available_at']), at('2027-01-04T09:00'))
        self.assertEqual(at(c['recur_next_due']), at('2027-01-18T09:00'))

    def test_monthly_offline_jump_keeps_day_31(self):
        self.now = at('2026-01-31T09:00')
        c = self.create(recur_type='interval', recur_interval_days=1, recur_interval_unit='months')
        self.sweep('2026-08-30T09:00')
        self.assertEqual(at(c['available_at']), at('2026-07-31T00:00'))
        self.assertEqual(at(c['recur_next_due']), at('2026-08-31T00:00'))

    def test_future_initial_occurrences_missed_offline_have_no_penalty(self):
        c = self.create(available_at='2026-12-01T09:00', recur_type='interval', recur_interval_days=1,
                        recur_available_time='09:00', recur_due_offset_minutes=60, overdue_penalty=3)
        self.sweep('2026-12-10T12:00')
        self.assertEqual(at(c['available_at']), at('2026-12-10T09:00'))
        engine.sweep_overdue_chores(self.chores, self.rewards, self.hass)
        self.assertFalse(self.rewards)

    def test_schedule_api_normalizes_mixed_naive_and_aware_boundaries(self):
        self.create(recur_type='interval', recur_interval_days=1)
        data = {'chores': self.chores, 'rewards': self.rewards}
        replies, errors = [], []
        connection = types.SimpleNamespace(send_result=lambda *args: replies.append(args),
                                           send_error=lambda *args: errors.append(args))
        api = adapter_functions('chores_websocket_api.py', ['ws_chores_schedule'],
                                _entry_data_or_error=lambda *args: data, async_update_chore_schedule=AsyncMock())
        asyncio.run(api['ws_chores_schedule'](self.hass, connection,
                    {'id': 1, 'start': '2026-11-23T00:00', 'end': '2026-11-30T00:00+01:00'}))
        self.assertFalse(errors)
        self.assertTrue(replies[0][1]['items'])

    def test_sensor_reset_with_zero_expiration_never_exposes_active_work(self):
        c = self.create()
        self.complete(c)
        self.approve(c)
        c['expiration_minutes'] = 0
        self.events.clear()
        engine.reset_recurring_chore(self.chores, self.hass, c['id'])
        self.assertEqual(c['status'], 'expired')
        self.assertFalse(self.events)

    def test_no_occurrence_storage_in_new_and_migrated_records(self):
        c = self.create(recur_type='interval', recur_interval_days=1)
        self.complete(c)
        self.approve(c)
        self.sweep('2026-11-24T00:00')
        for key in ('occurrence_history', 'legacy_schedule', 'stars_disbursed', 'penalty_stars'):
            self.assertNotIn(key, c)
        legacy = {'id': 'old', 'status': 'open', 'created_at': self.now.isoformat(),
                  'due_date': None, 'streak_count': 7, 'quantity_total': 3, 'quantity_remaining': 2}
        engine.migrate_chore(legacy, self.now)
        self.assertNotIn('occurrence_history', legacy)
        self.assertNotIn('legacy_schedule', legacy)
        self.assertEqual(legacy['streak_count'], 7)
        self.assertEqual(legacy['quantity_remaining'], 2)

    def test_one_off_deletion_keeps_existing_ledger_and_single_penalty(self):
        reward_engine.add_stars(self.rewards, 'alice', 10, reason='Existing award')
        existing = deepcopy(self.rewards['ledger'][0])
        c = self.create(recur_due_offset_minutes=60, expiration_minutes=120, overdue_penalty=3, star_value=5)
        self.sweep('2026-11-23T11:00')
        self.assertNotIn(c['id'], self.chores)
        self.assertEqual(reward_engine.get_balance(self.rewards, 'alice'), 7)
        self.assertEqual(self.rewards['ledger'][0], existing)
        self.assertEqual(len(self.rewards['ledger']), 2)
        self.sweep('2026-11-24T11:00')
        self.assertEqual(len(self.rewards['ledger']), 2)

    def test_future_one_off_missed_offline_is_deleted_and_persisted_once(self):
        c = self.create(available_at='2026-11-24T09:00', expiration_minutes=120, overdue_penalty=3)
        self.now = at('2026-11-25T09:00')
        save_chores, save_rewards = AsyncMock(), AsyncMock()
        api = adapter_functions('chores_websocket_api.py', ['async_update_chore_schedule'],
                                _save_chores=save_chores, _save_rewards=save_rewards)
        data = {'chores': self.chores, 'rewards': self.rewards}
        asyncio.run(api['async_update_chore_schedule'](self.hass, data))
        self.assertNotIn(c['id'], self.chores)
        self.assertEqual(save_chores.await_count, 1)
        asyncio.run(api['async_update_chore_schedule'](self.hass, data))
        self.assertEqual(save_chores.await_count, 1)
        self.assertFalse(self.rewards)

    def test_zero_expiration_is_rejected(self):
        with self.assertRaises(engine.ChoreError):
            self.create(expiration_minutes=0)
        self.assertFalse(self.chores)

    def test_expired_sensor_template_remains_reusable(self):
        c = self.create(expiration_minutes=60, auto_create_trigger={'entity_id': 'sensor.dryer', 'to_state': 'off'})
        self.sweep('2026-11-23T10:00')
        self.assertIs(self.chores[c['id']], c)
        self.assertEqual(c['status'], 'expired')
        engine.reset_recurring_chore(self.chores, self.hass, c['id'])
        self.assertEqual(c['status'], 'open')
        self.assertIs(self.chores[c['id']], c)

    def test_approved_rollover_keeps_ledger_streak_and_rotation_without_repayment(self):
        c = self.create(recur_type='interval', recur_interval_days=1, star_value=5,
                        assignment_mode='auto_rotation', rotation_group=['alice', 'bob'], quantity_total=2)
        self.complete(c)
        self.complete(c)
        self.approve(c)
        ledger = deepcopy(self.rewards['ledger'])
        self.sweep('2026-11-24T00:00')
        self.assertEqual(self.rewards['ledger'], ledger)
        self.assertEqual(c['streak_count'], 1)
        self.assertEqual(c['assigned_to'], 'bob')
        self.assertEqual(c['quantity_remaining'], 2)
        self.assertIsNone(c['approved_at'])
        self.assertIsNone(c['completed_at'])

    def test_duration_validation_rejects_invalid_values_atomically(self):
        c = self.create(recur_due_offset_minutes=60, expiration_minutes=120)
        original = deepcopy(c)
        for key, values in (('recur_due_offset_minutes', [0, -1, 1.0, 1.5, True, 'abc', '1.5', '1_0', float('inf'), {}, []]),
                            ('expiration_minutes', [0, -1, 1, 14, 15.0, 15.5, True, 'abc', '15.5', float('nan'), {}, []])):
            for value in values:
                with self.subTest(key=key, value=value):
                    with self.assertRaises(engine.ChoreError): self.create(**{key: value})
                    with self.assertRaises(engine.ChoreError):
                        engine.update_chore(self.chores, c['id'], {'title': 'Rejected', key: value})
                    self.assertEqual(c, original)
                    self.assertEqual(len(self.chores), 1)

    def test_duration_minima_blanks_and_partial_update_relationship(self):
        c = self.create(recur_due_offset_minutes=1, expiration_minutes=15)
        for fields in ({'recur_due_offset_minutes': 15}, {'expiration_minutes': 1},
                       {'recur_due_offset_minutes': 16}, {'recur_due_offset_minutes': 60, 'expiration_minutes': 60}):
            with self.assertRaises(engine.ChoreError): engine.update_chore(self.chores, c['id'], fields)
        engine.update_chore(self.chores, c['id'], {'recur_due_offset_minutes': 60, 'expiration_minutes': 61})
        engine.update_chore(self.chores, c['id'], {'recur_due_offset_minutes': ''})
        self.assertIsNone(c['due_date'])
        engine.update_chore(self.chores, c['id'], {'expiration_minutes': None})
        self.assertIsNone(c['expires_at'])

    def test_legacy_zero_keeps_deadline_and_immediate_recurrence(self):
        for version in (None, 1):
            for deadline in (None, '2026-11-23T19:00+01:00'):
                with self.subTest(version=version, deadline=deadline):
                    self.now = at('2026-11-23T09:00')
                    c = self.create(recur_type='interval', recur_interval_days=1)
                    c['recur_due_offset_minutes'] = 0
                    c['due_date'] = deadline
                    if version is None: del c['schedule_version']
                    engine.migrate_chore(c, self.now)
                    self.assertEqual(c['recur_due_offset_minutes'], 0)
                    self.assertEqual(c['due_date'], deadline)
                    engine.update_chore(self.chores, c['id'], {'title': 'Legacy title', 'expiration_minutes': 1440})
                    self.assertEqual(c['due_date'], deadline)
                    with self.assertRaises(engine.ChoreError):
                        engine.update_chore(self.chores, c['id'], {'recur_due_offset_minutes': 0})
                    engine.update_chore(self.chores, c['id'], {'expiration_minutes': None})
                    self.assertEqual(c['due_date'], deadline)
                    # Approval must still leave an immediate deadline on the next occurrence.
                    self.complete(c)
                    self.approve(c)
                    self.sweep('2026-11-24T00:00')
                    self.assertEqual(c['due_date'], c['available_at'])
                    engine.update_chore(self.chores, c['id'], {'recur_due_offset_minutes': None})
                    self.assertIsNone(c['due_date'])


    def test_expiration_closes_dependent_with_multiple_prerequisites(self):
        prerequisite = self.create(expiration_minutes=15, star_value=5)
        other = self.create()
        dependent = self.create(dependencies=[prerequisite['id'], other['id']])
        self.sweep('2026-11-23T09:15')
        for c in (prerequisite, dependent):
            self.assertNotIn(c['id'], self.chores)
            self.assertEqual(c['status'], 'expired')
            self.assertIsNone(c['approved_at'])
        self.assertIn(other['id'], self.chores)
        self.assertFalse(self.rewards.get('ledger'))

    def test_manual_deletion_requires_unlinking_first(self):
        prerequisite = self.create()
        dependent = self.create(dependencies=[prerequisite['id']])
        with self.assertRaises(engine.ChoreError) as error:
            engine.delete_chore(self.chores, prerequisite['id'])
        self.assertEqual(error.exception.code, 'has_dependents')
        self.assertIn(prerequisite['id'], self.chores)
        engine.update_chore(self.chores, dependent['id'], {'dependencies': []})
        engine.delete_chore(self.chores, prerequisite['id'])
        self.assertNotIn(prerequisite['id'], self.chores)
        self.complete(dependent)

    def test_dependency_requires_approval_not_just_completion_or_expiration(self):
        prerequisite = self.create()
        dependent = self.create(dependencies=[prerequisite['id']])
        for status in ('open', 'pending_verification', 'expired'):
            prerequisite['status'] = status
            with self.assertRaises(engine.ChoreError) as error:
                self.complete(dependent)
            self.assertEqual(error.exception.code, 'dependencies_not_met')
        prerequisite['status'] = 'pending_verification'
        self.approve(prerequisite)
        self.complete(dependent)

    def test_expiration_cascades_without_extra_penalties_or_rewards(self):
        a = self.create(expiration_minutes=15, recur_due_offset_minutes=1, overdue_penalty=3)
        b = self.create(dependencies=[a['id']], overdue_penalty=5, recur_due_offset_minutes=120)
        c = self.create(dependencies=[b['id']], overdue_penalty=7, recur_due_offset_minutes=180)
        self.sweep('2026-11-23T09:15')
        self.assertFalse(self.chores)
        self.assertTrue(all(x['status'] == 'expired' for x in (a,b,c)))
        self.assertEqual(self.rewards['balances']['alice'], -3)
        self.assertEqual(len(self.rewards['ledger']), 1)
        self.sweep('2026-11-23T12:00')
        self.assertEqual(self.rewards['balances']['alice'], -3)

    def test_approved_and_submitted_dependencies_survive_expiration(self):
        a = self.create(expiration_minutes=15)
        b = self.create(dependencies=[a['id']], expiration_minutes=60)
        self.complete(a)
        self.approve(a)
        self.sweep('2026-11-23T09:15')
        self.complete(b)
        self.sweep('2026-11-23T11:00')
        self.assertEqual(a['status'], 'approved')
        self.assertEqual(b['status'], 'pending_verification')
        self.assertIn(b['id'], self.chores)

    def test_pending_dependent_is_not_abandoned(self):
        a = self.create(expiration_minutes=15)
        b = self.create(dependencies=[a['id']])
        b['status'] = 'pending_verification'
        b['completed_at'] = self.now.isoformat()
        self.sweep('2026-11-23T09:15')
        self.assertEqual(b['status'], 'pending_verification')
        self.approve(b)
        self.assertEqual(b['status'], 'approved')

    def test_recurring_dependencies_close_only_current_occurrence(self):
        a = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=600)
        b = self.create(recur_type='interval', recur_interval_days=1, dependencies=[a['id']])
        nxt = b['recur_next_due']
        self.sweep('2026-11-23T10:00')
        self.assertEqual((a['status'], b['status']), ('expired', 'expired'))
        self.assertEqual(b['recur_next_due'], nxt)
        self.assertEqual(b['dependencies'], [a['id']])
        self.sweep('2026-11-24T00:00')
        self.assertEqual((a['status'], b['status']), ('open', 'open'))
        self.complete(a)
        self.approve(a)
        self.complete(b)

    def test_future_recurring_dependent_survives_prerequisite_rollover(self):
        a = self.create(recur_type='interval', recur_interval_days=1, expiration_minutes=600)
        b = self.create(available_at='2026-11-24T00:00', dependencies=[a['id']])
        self.sweep('2026-11-23T10:00')
        self.assertEqual(b['status'], 'scheduled')
        self.sweep('2026-11-24T00:00')
        self.assertEqual(b['status'], 'open')
        self.complete(a)
        self.approve(a)
        self.complete(b)

    def test_permanently_missing_dependency_never_unlocks_future_cycles(self):
        a = self.create(expiration_minutes=15)
        b = self.create(recur_type='interval', recur_interval_days=1, dependencies=[a['id']])
        self.sweep('2026-11-23T09:15')
        self.assertEqual(b['status'], 'expired')
        self.assertEqual(b['dependencies'], [a['id']])
        self.sweep('2026-11-24T00:00')
        self.assertEqual(b['status'], 'expired')
        self.assertIn(b['id'], self.chores)
        self.assertFalse(self.rewards)

    def test_future_oneoff_with_deleted_prerequisite_expires(self):
        a = self.create(expiration_minutes=15)
        b = self.create(available_at='2026-11-24T09:00', dependencies=[a['id']])
        self.sweep('2026-11-23T09:15')
        self.assertNotIn(b['id'], self.chores)
        self.assertEqual(b['status'], 'expired')

    def test_expiration_cycle_terminates_and_sensor_templates_survive(self):
        a = self.create(expiration_minutes=15)
        b = self.create(auto_create_trigger={'entity_id':'sensor.test'}, dependencies=[a['id']])
        a['dependencies'] = [b['id']]
        self.sweep('2026-11-23T09:15')
        self.assertEqual(b['status'], 'expired')
        self.assertIn(b['id'], self.chores)
        self.assertIsNotNone(b['auto_create_trigger'])

    def test_migrated_expiration_edit_preserves_deadline_and_other_dates(self):
        c = self.create(recur_due_offset_minutes=120)
        c.pop('schedule_version')
        c['created_at'] = '2026-11-01T09:00+01:00'
        c['due_date'] = '2026-11-24T19:00+01:00'
        engine.migrate_chore(c, self.now)
        c['reminders_fired'] = [60]
        before = deepcopy(c)
        with self.assertRaises(engine.ChoreError):
            engine.update_chore(self.chores,c['id'],{'title':'Rejected','expiration_minutes':180})
        self.assertEqual(c,before)
        delay = int((at(c['due_date']) - at(c['available_at'])).total_seconds()/60) + 60
        engine.update_chore(self.chores,c['id'],{'expiration_minutes':delay})
        for key in ('due_date','recur_next_due','reminders_fired','status','available_at'):
            self.assertEqual(c[key],before[key])
        self.assertIn(c['id'], self.chores)
        engine.update_chore(self.chores,c['id'],{'recur_due_offset_minutes':60})
        self.assertEqual(at(c['due_date']),at(c['available_at'])+timedelta(minutes=60))

    def test_normal_expiration_edit_preserves_cursor_and_reminders(self):
        c = self.create(recur_type='interval',recur_interval_days=1,recur_due_offset_minutes=120)
        c['reminders_fired'] = [60]
        before = deepcopy(c)
        engine.update_chore(self.chores,c['id'],{'expiration_minutes':180})
        for key in ('due_date','recur_next_due','reminders_fired','status','available_at'):
            self.assertEqual(c[key],before[key])
        self.assertEqual(at(c['expires_at']),at(c['available_at'])+timedelta(minutes=180))

    def test_empty_store_and_backup_survive_successive_restarts(self):
        c = self.create(recur_due_offset_minutes=1,expiration_minutes=15,overdue_penalty=3)
        with tempfile.TemporaryDirectory() as directory:
            async def executor(fn,*args): return fn(*args)
            hass = types.SimpleNamespace(config=types.SimpleNamespace(path=lambda *parts: str(Path(directory).joinpath(*parts))),
                                         async_add_executor_job=executor)
            store = types.SimpleNamespace(async_load=AsyncMock(),async_save=AsyncMock())
            api = adapter_functions('store.py',['_backup_file_path','_write_backup_file','_read_backup_file',
                                               '_backup_data','_maybe_restore_backup','backup_chores'], os=os,json=json)
            # A stale non-empty durable copy exists before the last chore expires.
            asyncio.run(api['backup_chores'](hass,deepcopy(self.chores)))
            self.sweep('2026-11-23T09:15')
            self.assertFalse(self.chores)
            self.assertEqual(self.rewards['balances']['alice'],-3)
            asyncio.run(store.async_save(deepcopy(self.chores)))
            self.assertEqual(store.async_save.call_args.args, ({},))
            # Even if refreshing the backup was interrupted, {} must win.
            store.async_load.return_value = {}
            asyncio.run(api['_maybe_restore_backup'](hass,store,'chores_backup.json',label='chores'))
            self.assertEqual(store.async_save.await_count,1)
            asyncio.run(api['backup_chores'](hass,self.chores))
            filename = Path(api['_backup_file_path'](hass,api['CHORES_BACKUP_FILENAME']))
            self.assertEqual(json.loads(filename.read_text()),{})
            for restart in range(3):
                store.async_load.return_value = {}
                asyncio.run(api['_maybe_restore_backup'](hass,store,api['CHORES_BACKUP_FILENAME'],label='chores'))
                self.chores = deepcopy(store.async_load.return_value)
                self.sweep('2026-11-24T09:00')
                self.assertFalse(self.chores)
                self.assertEqual(self.rewards['balances']['alice'],-3)
            self.assertEqual(store.async_save.await_count,1)
            # Missing/invalid Stores still recover, including a valid empty backup.
            for invalid in (None, [], 'corrupt'):
                store.async_load.return_value = invalid
                asyncio.run(api['_maybe_restore_backup'](hass,store,api['CHORES_BACKUP_FILENAME'],label='chores'))
                self.assertEqual(store.async_save.call_args.args,({},))
            filename.write_text('{invalid json')
            count = store.async_save.await_count
            asyncio.run(api['_maybe_restore_backup'](hass,store,api['CHORES_BACKUP_FILENAME'],label='chores'))
            self.assertEqual(store.async_save.await_count,count)
            filename.write_text(json.dumps({c['id']:c}))
            asyncio.run(api['_maybe_restore_backup'](hass,store,api['CHORES_BACKUP_FILENAME'],label='chores'))
            self.assertEqual(store.async_save.call_args.args,({c['id']:c},))

    def test_cascade_is_independent_of_store_order_and_late_poll(self):
        for reverse in (False, True):
            self.chores, self.rewards = {}, {}
            self.now = at('2026-11-23T09:00')
            a = self.create(expiration_minutes=60)
            b = self.create(dependencies=[a['id']],expiration_minutes=120,
                            recur_due_offset_minutes=90,overdue_penalty=5)
            c = self.create(dependencies=[b['id']],expiration_minutes=180,star_value=9)
            if reverse: self.chores = dict(reversed(list(self.chores.items())))
            changed = self.sweep('2026-11-23T13:00')
            self.assertFalse(self.chores)
            self.assertEqual({x['id'] for x in changed},{a['id'],b['id'],c['id']})
            self.assertFalse(self.rewards)

    def test_simultaneous_recurring_rollover_in_both_store_orders(self):
        for reverse in (False,True):
            self.chores,self.rewards = {},{}
            self.now = at('2026-11-23T09:00')
            a = self.create(recur_type='interval',recur_interval_days=1)
            b = self.create(recur_type='interval',recur_interval_days=1,dependencies=[a['id']])
            if reverse: self.chores = dict(reversed(list(self.chores.items())))
            self.sweep('2026-11-24T00:00')
            self.assertEqual((a['status'],b['status']),('open','open'))
            self.complete(a); self.approve(a); self.complete(b)

    def test_future_dependent_opens_while_prerequisite_still_expired(self):
        a = self.create(recur_type='interval',recur_interval_days=1,expiration_minutes=600)
        b = self.create(available_at='2026-11-23T11:00',dependencies=[a['id']])
        self.sweep('2026-11-23T10:00')
        self.assertEqual(b['status'],'scheduled')
        self.sweep('2026-11-23T11:00')
        self.assertEqual(b['status'],'expired')
        self.assertNotIn(b['id'],self.chores)

    def test_propagation_preserves_already_applied_penalty(self):
        a = self.create(expiration_minutes=60)
        b = self.create(dependencies=[a['id']],recur_due_offset_minutes=1,overdue_penalty=5)
        self.now = at('2026-11-23T09:30')
        engine.sweep_overdue_chores(self.chores,self.rewards,self.hass)
        ledger = deepcopy(self.rewards['ledger'])
        self.sweep('2026-11-23T10:00')
        self.assertEqual(b['status'],'expired')
        self.assertEqual(self.rewards['ledger'],ledger)

    def test_migration_preserves_known_calendar_day_and_restart_is_idempotent(self):
        for fields, nxt, following in (
            ({'recur_type':'weekdays','recur_weekdays':[5]}, '2026-11-28T19:00+01:00','2026-12-05T00:00'),
            ({'recur_type':'interval','recur_interval_days':3}, '2026-11-28T19:00+01:00','2026-12-01T00:00'),
            ({'recur_type':'weekdays','recur_weekdays':[5]}, '2026-11-27T23:30Z','2026-12-05T00:00'),
        ):
            with self.subTest(fields=fields,nxt=nxt):
                legacy = engine.default_chore(status='approved',created_at='2026-11-01T09:00+01:00',
                                               recur_next_due=nxt,**fields)
                del legacy['schedule_version']
                self.assertTrue(engine.migrate_chore(legacy,self.now))
                self.assertEqual(at(legacy['recur_next_due']),at('2026-11-28T00:00'))
                self.assertEqual(legacy['status'],'approved')
                self.assertEqual(engine._calendar_occurrence(legacy,at(legacy['recur_next_due'])),at(following))
                saved = deepcopy(legacy)
                restarted = deepcopy(saved)
                self.assertFalse(engine.migrate_chore(restarted,at('2026-11-27T23:59')))
                self.assertEqual(restarted,saved)

    def test_migration_midnight_and_real_offline_catchup(self):
        for now in ('2026-11-27T23:59','2026-11-28T00:01','2026-12-15T12:00'):
            with self.subTest(now=now):
                self.now = at(now)
                c = engine.default_chore(status='approved',assigned_to='alice',recur_type='weekdays',
                                         recur_weekdays=[5],recur_next_due='2026-11-28T19:00+01:00',
                                         created_at='2026-11-01T09:00+01:00',recur_due_offset_minutes=120)
                del c['schedule_version']
                engine.migrate_chore(c,self.now)
                self.assertEqual(at(c['recur_next_due']),at('2026-11-28T00:00'))
                self.chores = {c['id']:c}
                self.sweep(now)
                if now == '2026-11-27T23:59':
                    self.assertEqual(c['status'],'approved')
                else:
                    expected = '2026-12-12T00:00' if now.startswith('2026-12') else '2026-11-28T00:00'
                    self.assertEqual(at(c['available_at']),at(expected))
                    self.assertEqual(c['status'],'open')
                self.assertFalse(self.rewards)

    def test_open_undated_chore_persists_across_planning_ranges(self):
        c = self.create()
        c['available_at'] = at('2026-11-01T09:00').isoformat()
        before = deepcopy(c)
        for start,end in [('2026-11-23','2026-11-30'),('2026-12-01','2026-12-08')]:
            result = engine.project_schedule(self.chores,at(start),at(end),self.now)
            self.assertEqual(result['items'],[])
            self.assertEqual([x['chore_id'] for x in result['undated']],[c['id']])
        self.assertEqual(c,before)
        c['status'] = 'pending_verification'
        result = engine.project_schedule(self.chores,at('2026-12-01'),at('2026-12-08'),self.now)
        self.assertEqual(result['undated'][0]['status'],'waiting')

    def test_planning_distinguishes_future_due_and_closed_chores(self):
        future = self.create(available_at='2026-11-25T09:00')
        dated = self.create(recur_due_offset_minutes=120)
        expired = self.create(recur_type='interval',recur_interval_days=1)
        expired['status'] = 'expired'
        result = engine.project_schedule(self.chores,at('2026-11-23'),at('2026-11-30'),self.now)
        self.assertEqual(result['undated'],[])
        item = next(x for x in result['items'] if x['chore_id']==future['id'])
        self.assertEqual(item['status'],'upcoming')
        self.assertEqual(at(item['due']),at(future['available_at']))
        item = next(x for x in result['items'] if x['chore_id']==dated['id'])
        self.assertEqual(at(item['due']),at(dated['due_date']))
        self.assertFalse(any(x['chore_id']==expired['id'] and x['status']=='open' for x in result['items']))
        self.sweep('2026-11-25T09:00')
        result = engine.project_schedule(self.chores,at('2026-12-01'),at('2026-12-08'),self.now)
        self.assertIn(future['id'],[x['chore_id'] for x in result['undated']])

    def test_undated_recurring_planning_keeps_future_projections(self):
        c = self.create(recur_type='interval',recur_interval_days=3)
        result = engine.project_schedule(self.chores,at('2026-11-23'),at('2026-12-01'),self.now)
        self.assertEqual([x['chore_id'] for x in result['undated']],[c['id']])
        projected = [x for x in result['items'] if x['projected']]
        self.assertEqual([at(x['available_at']) for x in projected],
                         [at('2026-11-26T00:00'),at('2026-11-29T00:00')])
        self.assertTrue(all(x['due_date'] is None for x in projected))

    def test_notifications_keep_dedup_after_expiration_edit_and_restart(self):
        c = self.create(recur_due_offset_minutes=120,reminder_minutes=[60])
        self.now = at('2026-11-23T10:05')
        send = AsyncMock()
        self.hass.services = types.SimpleNamespace(async_call=send)
        poll = adapter_functions('__init__.py',['_poll_chore_due_reminders'],
                                 _split_notify_target=lambda target:('notify','test'),
                                 _notification_click_data=lambda entry:{})['_poll_chore_due_reminders']
        profiles = {'alice':{'notifyChoreDue':True,'notifyTargets':['notify.test']}}
        def notify(): asyncio.run(poll(self.hass,None,self.chores,profiles))
        notify()
        self.assertEqual(send.await_count,1)
        for fields in ({'expiration_minutes':240},{'title':'Renamed','notes':'Notes'},
                       {'recur_due_offset_minutes':120,'reminder_minutes':[60]}):
            engine.update_chore(self.chores,c['id'],fields)
            notify()
            self.assertEqual(send.await_count,1)
            self.assertEqual(c['reminders_fired'],[60])
        self.chores = deepcopy(self.chores)
        c = self.chores[c['id']]
        store = types.SimpleNamespace(async_load=AsyncMock(return_value=self.chores),async_save=AsyncMock())
        loader = adapter_functions('store.py',['async_load_chores'])['async_load_chores']
        self.chores = asyncio.run(loader(store))
        notify()
        self.assertEqual(send.await_count,1)
        engine.update_chore(self.chores,c['id'],{'recur_due_offset_minutes':180})
        self.assertEqual(c['reminders_fired'],[])
        notify()
        self.assertEqual(send.await_count,1)
        self.now = at('2026-11-23T11:05')
        notify()
        self.assertEqual(send.await_count,2)

    def test_reminder_change_and_new_occurrence_allow_new_notifications(self):
        c = self.create(recur_type='interval',recur_interval_days=1,
                        recur_due_offset_minutes=120,reminder_minutes=[60],no_approval_required=True)
        # First recurrence starts at midnight, so use its actual deadline.
        self.now = at(c['due_date'])-timedelta(minutes=55)
        send = AsyncMock(); self.hass.services = types.SimpleNamespace(async_call=send)
        poll = adapter_functions('__init__.py',['_poll_chore_due_reminders'],
                                 _split_notify_target=lambda target:('notify','test'),
                                 _notification_click_data=lambda entry:{})['_poll_chore_due_reminders']
        profiles = {'alice':{'notifyChoreDue':True,'notifyTargets':['notify.test']}}
        def notify(): asyncio.run(poll(self.hass,None,self.chores,profiles))
        notify(); self.assertEqual(send.await_count,1)
        engine.update_chore(self.chores,c['id'],{'reminder_minutes':[30]})
        self.assertEqual(c['reminders_fired'],[])
        self.now = at(c['due_date'])-timedelta(minutes=25)
        notify(); self.assertEqual(send.await_count,2)
        self.complete(c)
        self.sweep('2026-11-24T00:00')
        self.assertEqual(c['reminders_fired'],[])
        self.now = at('2026-11-24T01:35')
        notify(); notify()
        self.assertEqual(send.await_count,3)

    def test_waiting_title_and_delays_preserve_closed_occurrence(self):
        for status in ('approved','expired'):
            with self.subTest(status=status):
                self.now = at('2026-11-23T00:00')
                c = self.create(recur_type='weekdays',recur_weekdays=[0],star_value=5,
                                recur_due_offset_minutes=120,expiration_minutes=180,no_approval_required=True)
                if status=='approved': self.complete(c)
                else: c['status']='expired'
                before,ledger = deepcopy(c),deepcopy(self.rewards)
                for fields in ({'title':'Changed','notes':'Changed','star_value':9},
                               {'recur_due_offset_minutes':60,'expiration_minutes':90,'assigned_to':'bob'}):
                    engine.update_chore(self.chores,c['id'],fields)
                    for key in ('id','status','available_at','due_date','expires_at','recur_next_due',
                                'approved_at','approved_by','completed_at','completed_by','streak_count',
                                'overdue_penalty_applied','reminders_fired'):
                        self.assertEqual(c[key],before[key],key)
                    self.assertEqual(self.rewards,ledger)
                with self.assertRaises(engine.ChoreError): self.complete(c)
                with self.assertRaises(engine.ChoreError): self.approve(c)
                self.sweep('2026-11-30T00:00')
                self.assertEqual(c['assigned_to'],'bob')
                self.assertEqual(at(c['due_date']),at('2026-11-30T01:00'))
                self.assertEqual(at(c['expires_at']),at('2026-11-30T01:30'))
                self.assertEqual(self.rewards,ledger)

    def test_waiting_calendar_edit_uses_anchor_not_approval(self):
        c = self.create(recur_type='weekdays',recur_weekdays=[0],no_approval_required=True,star_value=5)
        self.complete(c)
        self.now = at('2026-11-24T12:00')
        before,ledger = deepcopy(c),deepcopy(self.rewards)
        engine.update_chore(self.chores,c['id'],{'recur_weekdays':[2],'recur_available_time':'10:00'})
        self.assertEqual(at(c['recur_next_due']),at('2026-12-02T10:00'))
        self.assertEqual(c['status'],'approved')
        for key in ('due_date','expires_at','available_at','completed_at','approved_at','streak_count'):
            self.assertEqual(c[key],before[key])
        self.assertEqual(self.rewards,ledger)

    def test_waiting_new_start_and_interval_recalculate_only_future(self):
        c = self.create(recur_type='interval',recur_interval_days=3,no_approval_required=True)
        self.complete(c)
        old = deepcopy(c)
        engine.update_chore(self.chores,c['id'],{'available_at':'2026-12-01T00:00','recur_interval_days':2})
        self.assertEqual(at(c['recur_next_due']),at('2026-12-01T00:00'))
        self.assertEqual(c['available_at'],old['available_at'])
        self.assertEqual(c['status'],'approved')
        self.assertEqual(engine._calendar_occurrence(c,at(c['recur_next_due'])),at('2026-12-03T00:00'))

    def test_waiting_reprogramming_stays_future_until_normal_activation(self):
        c = self.create(recur_type='weekdays',recur_weekdays=[0],no_approval_required=True,star_value=5)
        self.complete(c)
        ledger = deepcopy(self.rewards)
        self.now = at('2026-11-24T12:00')
        engine.update_chore(self.chores,c['id'],{'available_at':'2026-11-24T00:00',
                           'recur_weekdays':[1],'recur_available_time':'18:00'})
        self.assertEqual(c['status'],'approved')
        self.assertEqual(at(c['recur_next_due']),at('2026-11-24T18:00'))
        self.sweep('2026-11-24T18:00')
        self.assertEqual(c['status'],'open')
        self.assertEqual(at(c['available_at']),at('2026-11-24T18:00'))
        self.assertEqual(self.rewards,ledger)

    def test_pending_and_closed_oneoffs_remain_uneditable(self):
        c = self.create()
        self.complete(c)
        before = deepcopy(c)
        with self.assertRaises(engine.ChoreError): engine.update_chore(self.chores,c['id'],{'title':'No'})
        self.assertEqual(c,before)
        self.approve(c)
        with self.assertRaises(engine.ChoreError): engine.update_chore(self.chores,c['id'],{'title':'No'})

    def test_waiting_edit_api_keeps_edit_assign_and_override_permissions(self):
        c = self.create(recur_type='interval',recur_interval_days=1,no_approval_required=True)
        self.complete(c)
        data = {'chores':self.chores}
        permissions = set()
        conn = types.SimpleNamespace(send_error=lambda *args: errors.append(args),send_result=lambda *args: results.append(args))
        errors,results=[],[]
        async def eligible(entry): return lambda uid: uid in ('alice','bob')
        api = adapter_functions('chores_websocket_api.py',['ws_update_chore'],
            _entry_data_or_error=lambda *args:data,async_update_chore_schedule=AsyncMock(),
            _has_permission=lambda entry,connection,key:key in permissions,
            _make_is_chores_eligible=eligible,_save_chores=AsyncMock())
        const = importlib.import_module(pkg.__name__+'.const')
        def edit(**fields):
            asyncio.run(api['ws_update_chore'](self.hass,conn,{'id':1,'chore_id':c['id'],**fields}))
        edit(title='Forbidden')
        self.assertEqual(errors[-1][1],'forbidden')
        permissions.add(const.PERMISSION_EDIT_CHORE)
        edit(title='Allowed')
        self.assertEqual(c['title'],'Allowed')
        edit(assigned_to='bob')
        self.assertEqual(c['assigned_to'],'alice')
        permissions.add(const.PERMISSION_ASSIGN)
        edit(assigned_to='bob')
        self.assertEqual(c['assigned_to'],'bob')
        before = deepcopy(c)
        edit(assigned_to='disabled')
        self.assertEqual(c,before)
        c['no_approval_required']=False
        edit(no_approval_required=True)
        self.assertFalse(c['no_approval_required'])
        permissions.add(const.PERMISSION_STAR_OVERRIDE)
        edit(no_approval_required=True)
        self.assertTrue(c['no_approval_required'])
        self.assertEqual(c['status'],'approved')

    def test_waiting_edit_preserves_deleted_prerequisite(self):
        c = self.create(recur_type='interval',recur_interval_days=1)
        c['status']='expired'
        c['dependencies']=['deleted-prerequisite']
        engine.update_chore(self.chores,c['id'],{'title':'Edited','dependencies':['deleted-prerequisite']})
        self.assertEqual(c['status'],'expired')
        self.assertEqual(c['dependencies'],['deleted-prerequisite'])
        with self.assertRaises(engine.ChoreError):
            engine.update_chore(self.chores,c['id'],{'dependencies':['new-missing']})

    def test_waiting_edits_next_day_hour_and_voluntary_same_day_occurrence(self):
        self.now = at('2026-11-23T10:00')
        c = self.create(recur_type='interval',recur_interval_days=1,recur_available_time='10:00',
                        no_approval_required=True,star_value=5)
        self.now = at('2026-11-23T12:00'); self.complete(c)
        before = deepcopy(c)
        self.now = at('2026-11-23T13:00')
        engine.update_chore(self.chores,c['id'],{'recur_available_time':'18:00'})
        self.assertEqual(at(c['recur_next_due']),at('2026-11-24T18:00'))
        self.assertEqual(c['status'],'approved')
        for key in ('available_at','due_date','completed_at','approved_at','streak_count'):
            self.assertEqual(c[key],before[key])
        engine.update_chore(self.chores,c['id'],{'available_at':'2026-11-23T00:00','recur_available_time':'18:00'})
        self.assertEqual(at(c['recur_next_due']),at('2026-11-23T18:00'))
        self.assertEqual(self.rewards['balances']['alice'],5)
        self.sweep('2026-11-23T17:59'); self.assertEqual(c['status'],'approved')
        self.sweep('2026-11-23T18:00'); self.assertEqual(c['status'],'open')
        self.complete(c)
        self.assertEqual(self.rewards['balances']['alice'],10)
        self.assertEqual(c['id'],before['id'])

    def test_explicit_past_schedules_rejected_atomically_but_history_editable(self):
        for fields in ({'available_at':'2026-11-23T08:00'},
                       {'available_at':'2026-11-23T09:00'},
                       {'available_at':'2026-11-23T00:00','recur_type':'interval',
                        'recur_interval_days':1,'recur_available_time':'08:00'}):
            with self.assertRaises(engine.ChoreError) as error: self.create(**fields)
            self.assertEqual(error.exception.code,'past_availability')
            self.assertFalse(self.chores)
        c = self.create()
        c['available_at'] = at('2026-11-01T09:00').isoformat()
        engine.update_chore(self.chores,c['id'],{'title':'Historical','notes':'Safe'})
        before = deepcopy(c)
        with self.assertRaises(engine.ChoreError):
            engine.update_chore(self.chores,c['id'],{'title':'Rejected','available_at':'2026-11-23T08:00'})
        self.assertEqual(c,before)
        waiting = self.create(recur_type='interval',recur_interval_days=1,no_approval_required=True)
        self.complete(waiting)
        before = deepcopy(waiting)
        with self.assertRaises(engine.ChoreError):
            engine.update_chore(self.chores,waiting['id'],{'available_at':'2026-11-23T00:00',
                                'recur_available_time':'08:00','title':'Rejected'})
        self.assertEqual(waiting,before)

    def test_reprogrammed_activation_applies_absence_and_emits_events(self):
        c = self.create(recur_type='interval',recur_interval_days=1,no_approval_required=True,
                        away_mode='bin')
        self.complete(c)
        engine.update_chore(self.chores,c['id'],{'available_at':'2026-11-24T00:00','recur_available_time':'18:00'})
        before_events = len(self.events)
        engine.set_away_checker(lambda uid, when: uid=='alice')
        changed = self.sweep('2026-11-24T18:00')
        self.assertEqual(c['assigned_to'],engine.CHORE_BIN_SENTINEL)
        self.assertIn(c,changed)
        new_events = self.events[before_events:]
        self.assertTrue(any(e.get('event')=='recurred' for e in new_events))
        self.assertTrue(any(e.get('event','').startswith('away_') for e in new_events))
        # Muting events must never mute absence rules.
        c['status']='approved'; c['assigned_to']='alice'
        count=len(self.events)
        engine.reset_recurring_chore(self.chores,self.hass,c['id'],emit_event=False)
        self.assertEqual(c['assigned_to'],engine.CHORE_BIN_SENTINEL)
        self.assertEqual(len(self.events),count)

    def test_scheduled_first_activation_uses_absence_rules_and_available_event(self):
        c = self.create(available_at='2026-11-24T10:00',away_mode='bin')
        engine.set_away_checker(lambda uid,when: uid=='alice')
        self.sweep('2026-11-24T10:00')
        self.assertEqual(c['assigned_to'],engine.CHORE_BIN_SENTINEL)
        self.assertTrue(any(e.get('event')=='available' for e in self.events))

    def test_duration_minutes_from_units_preserve_recurrence(self):
        for minutes in (1, 15, 90, 120, 2880, 3480):
            with self.subTest(minutes=minutes):
                c = self.create(recur_type='interval', recur_interval_days=1,
                                recur_due_offset_minutes=minutes)
                old = deepcopy(c)
                engine.update_chore(self.chores, c['id'], {'recur_due_offset_minutes': minutes})
                for key in ('available_at', 'due_date', 'recur_anchor', 'recur_next_due'):
                    self.assertEqual(c[key], old[key])


if __name__ == '__main__':
    unittest.main()
