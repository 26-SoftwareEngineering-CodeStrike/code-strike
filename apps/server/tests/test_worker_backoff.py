"""The deadline worker's retry backoff must not outlive the outage that caused it.

``run_forever`` grew the backoff while the database was unreachable. A non-transient
failure used to leave that value in place, so once a sweep started failing for a
reason of its own the worker kept idling for the last outage delay -- up to a full
minute -- between attempts that no longer needed to be spaced out.
"""
import threading

import pytest
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError

from scripts.expire_deadlines import MAX_BACKOFF_SECONDS, next_backoff, run_forever


class RecordingWaiter:
    """Stands in for the interruptible wait so the requested timeouts are observable."""

    def __init__(self, stop_after):
        self.timeouts = []
        self.stop_after = stop_after

    def __call__(self, stop, timeout):
        self.timeouts.append(timeout)
        return len(self.timeouts) >= self.stop_after


def sequence_sweep(outcomes):
    """A sweep that fails or succeeds according to a fixed script."""
    calls = {"n": 0}

    def sweep():
        calls["n"] += 1
        outcome = outcomes[min(calls["n"], len(outcomes)) - 1]
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    return sweep, calls


def transient():
    return OperationalError("SELECT 1", {}, Exception("server has gone away"))


def test_an_outage_backoff_does_not_survive_a_later_non_transient_failure():
    sweep, calls = sequence_sweep([transient(), transient(), transient(),
                                   ValueError("broken invariant")])
    waiter = RecordingWaiter(stop_after=6)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert calls["n"] == 6
    # The first three waits grow with the outage; the defect's waits return to the interval.
    assert waiter.timeouts == [5.0, 10.0, 20.0, 5.0, 5.0, 5.0]


def test_a_non_transient_failure_after_a_saturated_backoff_returns_to_the_interval():
    sweep, _ = sequence_sweep([transient()] * 6 + [ValueError("broken invariant")])
    waiter = RecordingWaiter(stop_after=8)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts[:6] == [5.0, 10.0, 20.0, 40.0, 60.0, 60.0]
    assert waiter.timeouts[6:] == [5.0, 5.0]
    assert max(waiter.timeouts) == MAX_BACKOFF_SECONDS


def test_a_non_transient_failure_does_not_grow_the_backoff():
    sweep, _ = sequence_sweep([ValueError("broken invariant")])
    waiter = RecordingWaiter(stop_after=4)

    run_forever(threading.Event(), 7.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [7.0, 7.0, 7.0, 7.0]


def test_a_transient_failure_after_a_non_transient_one_restarts_the_growth():
    sweep, _ = sequence_sweep([transient(), ValueError("broken invariant"),
                               transient(), transient()])
    waiter = RecordingWaiter(stop_after=4)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    # Growth restarts from the interval rather than resuming at the old doubled value.
    assert waiter.timeouts == [5.0, 5.0, 5.0, 10.0]


def test_a_success_still_resets_the_backoff():
    sweep, _ = sequence_sweep([transient(), transient(), 0])
    waiter = RecordingWaiter(stop_after=4)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [5.0, 10.0, 5.0, 5.0]


@pytest.mark.parametrize("error", [OperationalError("SELECT 1", {}, Exception("down")),
                                   InterfaceError("SELECT 1", {}, Exception("down")),
                                   PoolTimeoutError("pool exhausted")])
def test_every_transient_error_type_still_grows_the_backoff(error):
    sweep, _ = sequence_sweep([error, error])
    waiter = RecordingWaiter(stop_after=2)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [5.0, 10.0]


def test_the_growth_stays_bounded():
    sequence, current = [], 0.0
    for _ in range(10):
        current = next_backoff(current, 5.0)
        sequence.append(current)

    assert sequence == [5.0, 10.0, 20.0, 40.0, 60.0, 60.0, 60.0, 60.0, 60.0, 60.0]
    assert max(sequence) == MAX_BACKOFF_SECONDS


def test_a_non_transient_failure_still_reraises_in_once_mode():
    sweep, _ = sequence_sweep([ValueError("broken invariant")])

    with pytest.raises(ValueError):
        run_forever(threading.Event(), 5.0, once=True, sweep=sweep)


def test_the_worker_still_stops_during_an_idle_wait():
    sweep, _ = sequence_sweep([0])
    waiter = RecordingWaiter(stop_after=1)

    run_forever(threading.Event(), 5.0, sweep=sweep, waiter=waiter)

    assert waiter.timeouts == [5.0]
