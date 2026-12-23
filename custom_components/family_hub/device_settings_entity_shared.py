"""Shared helpers for the per-device settings entity platforms (select.py, number.py, text.py) and the Sync button(s) in button.py"""
from __future__ import annotations

from typing import Any, Optional

from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import DeviceInfo

from .const import (
    DEVICE_SETTINGS_EVENT_PRIVACY_PARTICIPATION_TOGGLE,
    DEVICE_SETTINGS_EVENT_PUSH,
    DEVICE_SETTINGS_EVENT_SCREENSAVER_TOGGLE,
    DOMAIN,
)


def _device_record(devices: dict[str, Any], device_id: str) -> dict[str, Any]:
    record = devices.get(device_id)
    if not isinstance(record, dict):
        record = {
            "settings": {}, "last_seen": None, "pending_seq": 0, "pending_settings": None,
            "device_name": None, "instances": {}, "screensaver_enabled": True,
            "privacy_participates": True,
        }
        devices[device_id] = record
    record.setdefault("settings", {})
    record.setdefault("pending_seq", 0)
    record.setdefault("pending_settings", None)
    record.setdefault("device_name", None)
    record.setdefault("instances", {})
    # see DEVICE_SETTINGS_EVENT_SCREENSAVER_TOGGLE's own comment in const.py - True
    record.setdefault("screensaver_enabled", True)
    # see DEVICE_SETTINGS_EVENT_PRIVACY_PARTICIPATION_TOGGLE's own comment in const.py - True
    record.setdefault("privacy_participates", True)
    return record


def _instance_record(device_record: dict[str, Any], instance_id: str) -> dict[str, Any]:
    instances = device_record.setdefault("instances", {})
    record = instances.get(instance_id)
    if not isinstance(record, dict):
        record = {"settings": {}, "last_seen": None, "pending_seq": 0, "pending_settings": None, "instance_label": None}
        instances[instance_id] = record
    record.setdefault("settings", {})
    record.setdefault("pending_seq", 0)
    record.setdefault("pending_settings", None)
    record.setdefault("instance_label", None)
    return record


def known_device_ids(entry_data: dict[str, Any]) -> list[str]:
    devices = entry_data.get("device_settings", {}).get("devices", {})
    return list(devices.keys()) if isinstance(devices, dict) else []


def known_instance_ids(entry_data: dict[str, Any], device_id: str) -> list[str]:
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    instances = record.get("instances") if isinstance(record, dict) else None
    return list(instances.keys()) if isinstance(instances, dict) else []


def device_name_for(entry_data: dict[str, Any], device_id: str) -> Optional[str]:
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    name = record.get("device_name") if isinstance(record, dict) else None
    return name or None


def instance_label_for(entry_data: dict[str, Any], device_id: str, instance_id: str) -> Optional[str]:
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    instances = record.get("instances") if isinstance(record, dict) else None
    instance_record = instances.get(instance_id) if isinstance(instances, dict) else None
    label = instance_record.get("instance_label") if isinstance(instance_record, dict) else None
    return label or None


def build_device_info(device_id: str, device_name: Optional[str]) -> DeviceInfo:
    return DeviceInfo(
        identifiers={(DOMAIN, device_id)},
        name=device_name or f"Family Hub Device {device_id[:8]}",
        manufacturer="Family Hub",
        model="Family Hub Device",
    )


def current_setting(entry_data: dict[str, Any], device_id: str, key: str, default: Any, instance_id: Optional[str] = None) -> Any:
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    if not isinstance(record, dict):
        return default
    if instance_id:
        instances = record.get("instances")
        record = instances.get(instance_id) if isinstance(instances, dict) else None
        if not isinstance(record, dict):
            return default
    settings = record.get("settings")
    if isinstance(settings, dict) and key in settings:
        return settings[key]
    return default


async def async_write_setting(entry_data: dict[str, Any], device_id: str, key: str, value: Any, instance_id: Optional[str] = None) -> None:
    """The write path every settings entity (select/number/text) shares -
    see this module's own docstring for why this stops short of pushing to
    the device itself. Targets the device record's own settings dict, or
    (with instance_id) one instance's own, nested underneath it."""
    blob = entry_data["device_settings"]
    device_record = _device_record(blob["devices"], device_id)
    target = _instance_record(device_record, instance_id) if instance_id else device_record
    target["settings"] = {**target.get("settings", {}), key: value}
    await entry_data["device_settings_store"].async_save(blob)


def push_settings_to_target(hass: HomeAssistant, entry_data: dict[str, Any], device_id: str, instance_id: Optional[str] = None) -> int:
    """Stages and live-broadcasts the current settings snapshot for one scope - the device itself (instance_id omitted) or one of its instances"""
    blob = entry_data["device_settings"]
    device_record = _device_record(blob["devices"], device_id)
    target = _instance_record(device_record, instance_id) if instance_id else device_record
    settings = dict(target.get("settings") or {})
    new_seq = int(target.get("pending_seq", 0)) + 1
    target["pending_seq"] = new_seq
    target["pending_settings"] = settings
    event_data = {"device_id": device_id, "seq": new_seq, "settings": settings}
    if instance_id:
        event_data["instance_id"] = instance_id
    hass.bus.async_fire(DEVICE_SETTINGS_EVENT_PUSH, event_data)
    return new_seq


def screensaver_enabled_for(entry_data: dict[str, Any], device_id: str) -> bool:
    """Current screensaver_enabled value for one device - see
    DEVICE_SETTINGS_EVENT_SCREENSAVER_TOGGLE's own comment in const.py for
    the full picture of why this is a top-level device-record field, not a
    "settings" dict entry like every DEVICE_SETTINGS_FIELDS value."""
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    if not isinstance(record, dict) or "screensaver_enabled" not in record:
        return True
    return bool(record["screensaver_enabled"])


async def async_set_screensaver_enabled(hass: HomeAssistant, entry_data: dict[str, Any], device_id: str, enabled: bool) -> None:
    """The one shared write path for the screensaver toggle - called directly by FamilyHubDeviceScreenSaverSwitch's own async_turn_on/ async_turn_off"""
    blob = entry_data["device_settings"]
    record = _device_record(blob["devices"], device_id)
    record["screensaver_enabled"] = bool(enabled)
    await entry_data["device_settings_store"].async_save(blob)
    hass.bus.async_fire(DEVICE_SETTINGS_EVENT_SCREENSAVER_TOGGLE, {"device_id": device_id, "enabled": bool(enabled)})


def privacy_participates_for(entry_data: dict[str, Any], device_id: str) -> bool:
    """Current privacy_participates value for one device - see
    DEVICE_SETTINGS_EVENT_PRIVACY_PARTICIPATION_TOGGLE's own comment in
    const.py. Mirrors screensaver_enabled_for above exactly."""
    devices = entry_data.get("device_settings", {}).get("devices", {})
    record = devices.get(device_id) if isinstance(devices, dict) else None
    if not isinstance(record, dict) or "privacy_participates" not in record:
        return True
    return bool(record["privacy_participates"])


async def async_set_privacy_participates(hass: HomeAssistant, entry_data: dict[str, Any], device_id: str, enabled: bool) -> None:
    """The one shared write path for the per-device Privacy Mode participation toggle"""
    blob = entry_data["device_settings"]
    record = _device_record(blob["devices"], device_id)
    record["privacy_participates"] = bool(enabled)
    await entry_data["device_settings_store"].async_save(blob)
    hass.bus.async_fire(DEVICE_SETTINGS_EVENT_PRIVACY_PARTICIPATION_TOGGLE, {"device_id": device_id, "enabled": bool(enabled)})


def safe_write_ha_state(entity: Any) -> None:
    """Best-effort async_write_ha_state - a no-op for an entity never
    actually added to a platform (unit tests, or the narrow first-load-
    ordering window sensor.py's own create_timer_sensor already documents),
    same defensive shape as sensor.py's remove_timer_sensor."""
    hass = getattr(entity, "hass", None)
    write = getattr(entity, "async_write_ha_state", None)
    if hass is not None and callable(write):
        write()


# --- 2026.12.3 (#56): forgetting devices ----------------------------------------------------------------------------
# Each browser that opens a Family Hub card reports in with its own device id and gets about a dozen settings entities.
# A browser that loses its storage (private browsing, cleared site data) comes back as a new device, so old ones piled
# up with no way to remove them. Now a device can be forgotten (Settings > Devices, or Delete on the device's page in
# Home Assistant), and devices (and dashboard placements) not seen for FORGET_AFTER_DAYS are forgotten on their own.
FORGET_AFTER_DAYS = 30

_DEVICE_ENTITY_MAPS = (
    "device_settings_select_entities", "device_settings_select_instance_entities",
    "device_settings_number_entities", "device_settings_number_instance_entities",
    "device_settings_text_entities", "device_settings_text_instance_entities",
    "device_settings_sync_entities", "device_settings_sync_instance_entities",
    "device_settings_screensaver_switch_entities", "device_settings_privacy_participates_switch_entities",
)
_INSTANCE_ENTITY_MAPS = (
    "device_settings_select_instance_entities", "device_settings_number_instance_entities",
    "device_settings_text_instance_entities", "device_settings_sync_instance_entities",
)


def device_id_from_identifiers(identifiers: Any) -> Optional[str]:
    """The Family Hub device id a Home Assistant device stands for, or None (the Family Hub hub device itself, say)."""
    for ident in identifiers or ():
        try:
            domain, value = ident[0], ident[1]
        except (TypeError, IndexError):
            continue
        if domain == DOMAIN and isinstance(value, str) and value.startswith("dev-"):
            return value
    return None


def _remove_from_registries(hass: HomeAssistant, device_ids: list[str], instance_ids: Optional[dict[str, list[str]]] = None) -> None:
    if device_ids:
        try:
            from homeassistant.helpers import device_registry as dr
            dev_reg = dr.async_get(hass)
            for device_id in device_ids:
                device = dev_reg.async_get_device(identifiers={(DOMAIN, device_id)})
                if device is not None:
                    # removing the device removes its entities with it
                    dev_reg.async_remove_device(device.id)
        except Exception:  # noqa: BLE001 - best effort, the records are already gone
            pass
    if instance_ids:
        try:
            from homeassistant.helpers import entity_registry as er
            ent_reg = er.async_get(hass)
            prefixes = []
            for device_id, ids in instance_ids.items():
                for instance_id in ids:
                    prefixes.append(f"family_hub_device_setting_{device_id}_{instance_id}_")
                    prefixes.append(f"family_hub_device_sync_{device_id}_{instance_id}")
            for entry in list(ent_reg.entities.values()):
                if entry.platform == DOMAIN and any(str(entry.unique_id).startswith(p) for p in prefixes):
                    ent_reg.async_remove(entry.entity_id)
        except Exception:  # noqa: BLE001
            pass


async def async_forget_devices(hass: HomeAssistant, entry_data: dict[str, Any], device_ids: list[str], *, from_registry: bool = True) -> list[str]:
    """Forgets these devices: their saved settings, their entities and their Home Assistant device. Returns the ids forgotten."""
    blob = entry_data.get("device_settings") or {}
    devices = blob.get("devices")
    if not isinstance(devices, dict):
        return []
    gone = [d for d in dict.fromkeys(device_ids) if d in devices]
    for device_id in gone:
        devices.pop(device_id, None)
        for key in _DEVICE_ENTITY_MAPS:
            mapping = entry_data.get(key)
            if isinstance(mapping, dict):
                mapping.pop(device_id, None)
    if gone:
        store = entry_data.get("device_settings_store")
        if store is not None:
            await store.async_save(blob)
        if from_registry:
            _remove_from_registries(hass, gone)
    return gone


def _older_than(stamp: Any, cutoff: Any) -> bool:
    from homeassistant.util import dt as dt_util
    if not stamp:
        return True
    parsed = dt_util.parse_datetime(str(stamp)) if hasattr(dt_util, "parse_datetime") else None
    if parsed is None:
        return False
    return parsed < cutoff


async def async_forget_stale(hass: HomeAssistant, entry_data: dict[str, Any], *, days: int = FORGET_AFTER_DAYS, keep: Optional[list[str]] = None) -> dict[str, Any]:
    """Forgets devices, and dashboard placements of a device, not seen for `days` days."""
    from datetime import timedelta
    from homeassistant.util import dt as dt_util
    blob = entry_data.get("device_settings") or {}
    devices = blob.get("devices")
    if not isinstance(devices, dict) or days <= 0:
        return {"devices": [], "instances": {}}
    cutoff = dt_util.utcnow() - timedelta(days=days)
    keep_set = set(keep or [])
    stale = [d for d, rec in devices.items() if d not in keep_set and isinstance(rec, dict) and _older_than(rec.get("last_seen"), cutoff)]
    forgotten = await async_forget_devices(hass, entry_data, stale)
    old_instances: dict[str, list[str]] = {}
    for device_id, rec in devices.items():
        instances = rec.get("instances") if isinstance(rec, dict) else None
        if not isinstance(instances, dict):
            continue
        ids = [i for i, irec in instances.items() if isinstance(irec, dict) and _older_than(irec.get("last_seen"), cutoff)]
        if not ids:
            continue
        for instance_id in ids:
            instances.pop(instance_id, None)
            for key in _INSTANCE_ENTITY_MAPS:
                mapping = entry_data.get(key)
                per_device = mapping.get(device_id) if isinstance(mapping, dict) else None
                if isinstance(per_device, dict):
                    per_device.pop(instance_id, None)
        old_instances[device_id] = ids
    if old_instances:
        store = entry_data.get("device_settings_store")
        if store is not None:
            await store.async_save(blob)
        _remove_from_registries(hass, [], old_instances)
    return {"devices": forgotten, "instances": old_instances}


def device_for_login(devices: dict[str, Any], refresh_token_id: Optional[str]) -> Optional[str]:
    """2026.12.3 (#56): the device last seen with this Home Assistant login (a refresh token belongs to one browser), if any."""
    if not refresh_token_id or not isinstance(devices, dict):
        return None
    best, best_seen = None, ""
    for device_id, record in devices.items():
        if isinstance(record, dict) and record.get("refresh_token_id") == refresh_token_id:
            seen = str(record.get("last_seen") or "")
            if best is None or seen > best_seen:
                best, best_seen = device_id, seen
    return best


def instance_for_path(device_record: dict[str, Any], path: str) -> Optional[str]:
    """2026.12.3 (#56): the placement this device already has on the same dashboard page, if any."""
    instances = device_record.get("instances") if isinstance(device_record, dict) else None
    if not path or not isinstance(instances, dict):
        return None
    for instance_id, record in instances.items():
        if isinstance(record, dict) and record.get("path") == path:
            return instance_id
    return None
