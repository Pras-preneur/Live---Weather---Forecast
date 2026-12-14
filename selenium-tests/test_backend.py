"""Tests that need the backend and database. They create a test account, so use a test database."""
import time
import pytest

pytestmark = pytest.mark.backend


def test_wrong_login_shows_error(app):
    app.open("/login")
    app.type("#email", "nobody@example.com")
    app.type("#password", "wrongpass123")
    app.click(".auth-cta")
    app.see(".form-error")


def test_register_then_open_dashboard(app):
    app.open("/register")
    app.type("#name", "Selenium User")
    app.type("#email", f"selenium{int(time.time())}@example.com")
    app.type("#password", "Testpass123")
    app.click(".auth-cta")
    app.see("button.avatar")
    app.open("/dashboard")
    app.wait.until(lambda d: d.title.startswith("My Dashboard"))


def test_resources_load(app):
    app.open("/resources")
    app.see(".call, .res-card h3")


def test_checklists_load(app):
    app.open("/checklists")
    app.see("details.cl-hazard")
