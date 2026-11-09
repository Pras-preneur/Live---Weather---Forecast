from __future__ import annotations

from datetime import date
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .features import HAZARDS


class _Strict(BaseModel):
    model_config = ConfigDict(extra="ignore")  # tolerate extra fields from the Node API; ignore them


class LocationIn(_Strict):
    code: Optional[str] = Field(None, max_length=80)
    name: Optional[str] = Field(None, max_length=120)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    isCoastal: bool = False
    isHilly: bool = False
    hazardTags: list[str] = Field(default_factory=list, max_length=12)

    @field_validator("hazardTags")
    @classmethod
    def _known(cls, v: list[str]) -> list[str]:
        return [t for t in v if t in HAZARDS]


class CurrentIn(_Strict):
    temperatureC: Optional[float] = None
    apparentTemperatureC: Optional[float] = None
    humidityPct: Optional[float] = None
    precipitationMm: Optional[float] = None
    pressureHpa: Optional[float] = None
    windSpeedKmh: Optional[float] = None
    windGustKmh: Optional[float] = None


class DayIn(_Strict):
    date: Optional[str] = None
    tempMaxC: Optional[float] = None
    tempMinC: Optional[float] = None
    apparentTempMaxC: Optional[float] = None
    precipitationMm: Optional[float] = None
    precipitationProbabilityPct: Optional[float] = None
    windSpeedMaxKmh: Optional[float] = None
    windGustMaxKmh: Optional[float] = None


class WeatherIn(_Strict):
    current: Optional[CurrentIn] = None
    daily: list[DayIn] = Field(..., min_length=1, max_length=16)


class AnalyzeRequest(_Strict):
    location: LocationIn
    weather: WeatherIn
    precip30dMm: Optional[float] = Field(None, ge=0, le=5000, description="Rain over the last 30 days, if known")
    asOf: Optional[date] = None


class FactorIn(_Strict):
    label: str = Field(..., max_length=120)
    value: Optional[float] = None
    unit: str = Field("", max_length=12)


class HazardIn(_Strict):
    hazard: str = Field(..., max_length=30)
    level: str = Field(..., pattern="^(Low|Moderate|High|Severe)$")
    confidence: str = Field("Medium", pattern="^(Low|Medium|High)$")
    factors: list[FactorIn] = Field(default_factory=list, max_length=6)
    notes: list[str] = Field(default_factory=list, max_length=6)


class OverallIn(_Strict):
    level: str = Field(..., pattern="^(Low|Moderate|High|Severe)$")
    hazard: str = Field(..., max_length=30)


class AnalysisIn(_Strict):
    overall: OverallIn
    hazards: list[HazardIn] = Field(..., min_length=1, max_length=6)
    validFor: Optional[str] = Field(None, max_length=60)


class AlertIn(_Strict):
    hazard: Optional[str] = Field(None, max_length=30)
    level: Optional[str] = Field(None, max_length=12)
    date: Optional[str] = Field(None, max_length=12)
    message: Optional[str] = Field(None, max_length=200)


class CurrentSummaryIn(_Strict):
    temperatureC: Optional[float] = None
    summary: Optional[str] = Field(None, max_length=60)


class ExplainRequest(_Strict):
    place: Optional[str] = Field(None, max_length=120)
    analysis: AnalysisIn
    alerts: list[AlertIn] = Field(default_factory=list, max_length=10)
    current: Optional[CurrentSummaryIn] = None
    language: str = Field("en", pattern="^(en|hi)$")
