"""Run as a supervised worker; deadline checks also run synchronously on admission."""
import argparse
import logging
import signal
import sys
import threading
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError

from app.core.config import get_settings
from app.core.logging_config import configure_logging
from app.db.session import get_session_factory
from app.modules.teams.service import expire_all

logger = logging.getLogger("app.worker")

MAX_BACKOFF_SECONDS = 60.0
# Only database reachability problems are retried with a growing delay. Anything else is
# a defect in the sweep itself and is reported with its traceback instead of being retried.
TRANSIENT_ERRORS = (OperationalError, InterfaceError, PoolTimeoutError)


def next_backoff(current: float, base: float) -> float:
    """Doubles the wait after each consecutive transient failure, capped at 60 seconds."""
    if current <= 0:
        return min(MAX_BACKOFF_SECONDS, base)
    return min(MAX_BACKOFF_SECONDS, current * 2)


def sweep_once() -> int:
    with get_session_factory()() as session:
        try:
            return expire_all(session)
        except Exception:
            session.rollback()
            raise


def wait_for_stop(stop, timeout: float, step: float = 0.25) -> bool:
    """Waits for ``timeout`` seconds or until ``stop`` is set, whichever comes first.

    A single blocking ``Event.wait`` is not enough: on Windows a lock acquire is not
    interrupted by a signal, so the handler would only run once the full timeout had
    elapsed. Slicing the wait keeps the shutdown responsive on every platform while
    ``stop`` remains a plain ``threading.Event``.
    """
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return stop.is_set()
        if stop.wait(timeout=min(step, remaining)):
            return True


def run_forever(stop, interval: float, *, once: bool = False, sweep=sweep_once,
                waiter=wait_for_stop) -> None:
    """Loops until ``stop`` is set. ``stop`` only needs ``wait(timeout)`` and ``is_set()``."""
    backoff = 0.0
    while True:
        try:
            expired = sweep()
        except Exception as error:
            if once:
                raise
            if isinstance(error, TRANSIENT_ERRORS):
                backoff = next_backoff(backoff, interval)
                logger.warning("Database unavailable (%s); retrying in %.1fs.",
                               type(error).__name__, backoff)
            else:
                # The database answered, so the backoff is no longer buying anything:
                # the sweep itself is broken. Carrying the outage backoff forward
                # would leave the worker idling for up to a minute between attempts
                # that no longer need to be spaced out.
                if backoff:
                    logger.info("Retry backoff reset after a non-transient failure.")
                backoff = 0.0
                logger.exception("Deadline sweep failed; admission checks still fail closed.")
        else:
            if backoff:
                logger.info("Database reachable again; retry backoff reset.")
            backoff = 0.0
            logger.info("Deadline sweep completed; %d competition(s) processed.", expired)
        if once:
            return
        if stop.is_set():
            logger.info("Worker stopped.")
            return
        if waiter(stop, backoff or interval):
            logger.info("Worker stopped during the idle wait.")
            return


def install_signal_handlers(stop: threading.Event) -> None:
    def request_stop(signum, _frame):
        logger.info("Received %s; stopping after the current sweep.", signal.Signals(signum).name)
        stop.set()

    for name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        # SIGBREAK exists on Windows only; it is how a console delivers an interrupt there.
        number = getattr(signal, name, None)
        if number is not None:
            signal.signal(number, request_stop)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--interval", type=float, default=5.0)
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if args.interval <= 0:
        parser.error("interval must be positive")
    configure_logging(get_settings().log_level)
    stop = threading.Event()
    if not args.once:
        install_signal_handlers(stop)
    run_forever(stop, args.interval, once=args.once)


if __name__ == "__main__":
    main()
