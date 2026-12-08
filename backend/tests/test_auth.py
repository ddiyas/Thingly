from concurrent.futures import ThreadPoolExecutor

from app.auth import current_user


def test_concurrent_first_requests_share_one_local_user(db_sessionmaker):
    """The app's first calls arrive together; creating the local user must not fail for either."""

    def call():
        with db_sessionmaker() as s:
            return current_user(s).id

    with ThreadPoolExecutor(max_workers=8) as pool:
        ids = list(pool.map(lambda _: call(), range(8)))
    assert len(set(ids)) == 1
