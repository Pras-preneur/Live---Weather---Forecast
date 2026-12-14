import os
import pathlib
import pytest
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

BASE_URL = os.getenv("BASE_URL", "http://localhost:5173")
SHOTS = pathlib.Path(__file__).parent / "screenshots"


@pytest.fixture
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--window-size=1366,900")
    options.add_argument("--force-prefers-reduced-motion")  # skips the intro animations
    if os.getenv("HEADLESS"):
        options.add_argument("--headless=new")
    d = webdriver.Chrome(options=options)
    yield d
    d.quit()


class App:
    def __init__(self, driver):
        self.d = driver
        self.wait = WebDriverWait(driver, 15)

    def open(self, route="/"):
        self.d.get(f"{BASE_URL}/#{route}")

    def see(self, css):
        return self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, css)))

    def click(self, css):
        self.wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, css))).click()

    def type(self, css, text):
        box = self.see(css)
        box.clear()
        box.send_keys(text)

    def has_text(self, css, text):
        return self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR, css), text))


@pytest.fixture
def app(driver):
    return App(driver)


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """Save a screenshot whenever a test fails."""
    report = (yield).get_result()
    if report.when == "call" and report.failed and "driver" in item.funcargs:
        SHOTS.mkdir(exist_ok=True)
        item.funcargs["driver"].save_screenshot(str(SHOTS / f"{item.name}.png".replace("/", "_")))
