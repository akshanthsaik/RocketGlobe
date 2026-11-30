from datetime import datetime, timezone

from app.services.sync.mappers import (
    extract_country_code,
    map_agency,
    map_launch,
    map_pad,
    map_rocket,
    parse_ll2_date,
)


def test_parse_ll2_date_handles_z_suffix_and_garbage():
    assert parse_ll2_date("2024-01-02T03:04:05Z") == datetime(2024, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    assert parse_ll2_date("not a date") is None
    assert parse_ll2_date(None) is None


def test_extract_country_code_uses_first_entry_preferring_alpha2():
    assert extract_country_code([{"alpha_3_code": "USA"}, {"alpha_2_code": "FR"}]) == "USA"
    assert extract_country_code([{"alpha_2_code": "US", "alpha_3_code": "USA"}]) == "US"
    assert extract_country_code("US") is None


def test_map_agency_flattens_type_country_and_logo():
    mapping = map_agency(
        {
            "id": 7,
            "name": "Agency",
            "type": {"name": "Government"},
            "country": [{"alpha_2_code": "US"}],
            "logo": {"image_url": "https://example/logo.png"},
            "inactive": True,
        },
        {},
    )
    assert mapping["ll2_id"] == 7
    assert mapping["type"] == "Government"
    assert mapping["country_code"] == "US"
    assert mapping["logo_url"] == "https://example/logo.png"
    assert mapping["is_active"] is False


def test_map_agency_omits_country_code_when_unresolvable():
    assert "country_code" not in map_agency({"id": 1, "name": "A", "country": []}, {})


def test_map_pad_skips_missing_or_invalid_coordinates():
    assert map_pad({"id": 1, "name": "P", "latitude": None, "longitude": 1.0}, {}) is None
    assert map_pad({"id": 1, "name": "P", "latitude": "north", "longitude": 1.0}, {}) is None

    mapping = map_pad({"id": 1, "name": "P", "latitude": "28.5", "longitude": -80.6}, {})
    assert (mapping["latitude"], mapping["longitude"]) == (28.5, -80.6)
    assert mapping["total_launch_count"] == 0


def test_map_rocket_resolves_manufacturer_only_when_known():
    item = {"id": 3, "name": "R", "families": [{"name": "Falcon"}], "manufacturer": {"id": 99}}
    assert map_rocket(item, {"manufacturers": {}})["manufacturer_id"] is None

    mapping = map_rocket(item, {"manufacturers": {99: 12}})
    assert mapping["manufacturer_id"] == 12
    assert mapping["family"] == "Falcon"


def test_map_launch_resolves_fks_status_and_webcast():
    item = {
        "id": "abc-123",
        "name": "L",
        "status": {"id": 1, "name": "Go for Launch", "abbrev": "Go"},
        "pad": {"id": 1},
        "rocket": {"configuration": {"id": 2}},
        "launch_service_provider": {"id": 3},
        "mission": {"name": "M", "type": {"name": "Comms"}, "orbit": {"name": "GTO"}},
        "image": {"image_url": "https://example/img.png"},
        "vid_urls": [{"priority": 10, "url": "https://example/live"}],
    }
    mapping = map_launch(item, {"pads": {1: 10}, "rockets": {2: 20}, "agencies": {}})

    assert mapping["ll2_id"] == "abc-123"
    assert (mapping["status"], mapping["status_id"], mapping["status_abbrev"]) == ("Go for Launch", 1, "Go")
    assert (mapping["pad_id"], mapping["rocket_id"]) == (10, 20)
    assert "agency_id" not in mapping
    assert (mapping["mission_type"], mapping["orbit"]) == ("Comms", "GTO")
    assert mapping["image_url"] == "https://example/img.png"
    assert mapping["video_url"] == "https://example/live"
    assert mapping["webcast_live"] is None
    assert "raw_data" not in mapping
