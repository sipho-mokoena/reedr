from reedr_worker.determinism import check_exact


def test_identical_runs_are_exact():
    assert check_exact(lambda: b"same") == (True, None)


def test_differing_runs_are_not_exact_and_say_so():
    outputs = iter([b"one", b"two"])
    exact, note = check_exact(lambda: next(outputs))
    assert exact is False
    assert "differ" in note


def test_an_op_without_a_deterministic_implementation_is_reported_verbatim():
    message = "linear_backward does not have a deterministic implementation, but you set 'torch.use_deterministic_algorithms(True)'."

    def run():
        raise RuntimeError(message)

    assert check_exact(run) == (False, message)


def test_other_errors_are_not_swallowed():
    def run():
        raise ValueError("bad voice")

    try:
        check_exact(run)
    except ValueError:
        return
    raise AssertionError("ValueError should propagate")
