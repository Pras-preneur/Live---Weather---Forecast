"""Tests that need only the frontend."""
import pytest


@pytest.mark.parametrize("route,title", [
    ("/", "Home"), ("/map", "Weather Map"), ("/locations", "Locations & Weather"),
    ("/checklists", "Checklists"), ("/resources", "Emergency Resources"), ("/about", "About"),
])
def test_page_opens(app, route, title):
    app.open(route)
    app.wait.until(lambda d: d.title.startswith(title))


def test_unknown_page(app):
    app.open("/nothing-here")
    app.has_text("main", "Page not found")


def test_sidebar_navigation(app):
    app.open("/about")
    app.click('a.nav-link[data-path="/resources"]')
    app.wait.until(lambda d: d.current_url.endswith("#/resources"))


@pytest.mark.parametrize("route", ["/dashboard", "/account", "/admin"])
def test_protected_pages_ask_for_login(app, route):
    app.open(route)
    app.wait.until(lambda d: "#/login" in d.current_url)


def test_login_empty_form(app):
    app.open("/login")
    app.click(".auth-cta")
    app.has_text("#email-err", "Enter a valid email address.")
    app.has_text("#password-err", "Enter your password.")


@pytest.mark.parametrize("password,message", [
    ("abc1", "Use at least 8 characters."),
    ("abcdefgh", "Include at least one number."),
    ("12345678", "Include at least one letter."),
])
def test_register_password_rules(app, password, message):
    app.open("/register")
    app.type("#name", "Test User")
    app.type("#email", "test@example.com")
    app.type("#password", password)
    app.click(".auth-cta")
    app.has_text("#password-err", message)


def test_show_password(app):
    app.open("/login")
    app.type("#password", "secret123")
    app.click(".pw-toggle")
    assert app.see("#password").get_attribute("type") == "text"


def test_continue_as_guest(app):
    app.open("/login")
    app.click(".auth-guest__btn")
    app.wait.until(lambda d: d.current_url.endswith("#/"))


def test_search_state(app):
    app.open("/about")
    app.type('input[type="search"][role="combobox"]', "Mahar")
    app.has_text(".search__list", "Maharashtra")


def test_theme_toggle(app):
    app.open("/about")
    app.click('button[aria-label="Switch to light theme"]')
    app.see('button[aria-label="Switch to dark theme"]')
