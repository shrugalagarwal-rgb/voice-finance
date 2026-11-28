try:
    import finance_engine as engine
except ImportError:
    import stub_engine as engine

ENGINE_NAME = engine.__name__


def run_review(company_id, period, compare_period):
    return engine.run_review(company_id, period, compare_period)


def get_transactions(company_id, period, department, category):
    fn = getattr(engine, "get_transactions", None)
    return fn(company_id, period, department, category) if fn else []
