"""Compact vector FC jump HUD; only its visible countdown ticks once a second."""
from __future__ import annotations

from html import escape

from PySide6.QtCore import QPointF, QRectF, Qt, QTimer
from PySide6.QtGui import QColor, QFontMetricsF, QPainter, QPen, QPolygonF
from PySide6.QtWidgets import QWidget, QSizePolicy

from carrier_jump import PHASE_ORDER, jump_view
from hud_window import (HudWindow, hud_font, COLOR_ACCENT, COLOR_CYAN,
                        COLOR_GREEN_TEXT, COLOR_LINE, COLOR_PANEL, COLOR_RED_TEXT,
                        COLOR_TEXT, COLOR_TEXT_MUTED, COLOR_YELLOW)
from i18n import tr

PHASE_LABELS = {
    "unknown": "Нет данных о прыжке",
    "idle": "Нет расписания прыжка",
    "scheduled": "До прыжка",
    "unscheduled": "Время вылета неизвестно",
    "awaiting": "Ожидание подтверждения",
    "cancelled": "Прыжок отменён",
    "arrived": "Прибытие подтверждено",
    "committed": "Подготовка к вылету",
    "lockdown": "Блокировка доков",
    "securing": "Фиксация авианосца",
    "powering": "Зарядка FSD",
    "initiating": "Запуск FSD",
    "countdown": "Финальный отсчёт",
    "entering": "Вход в гиперпространство",
    "traversing": "Гиперпереход",
    "exiting": "Выход из гиперпространства",
    "cooldown": "Охлаждение FSD",
    "ready": "Готовность к прыжку",
}


class CarrierJumpCanvas(QWidget):
    """A single scalable instrument: ring + route rail, no text tables/assets."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self._state = {}
        self._family, self._size = "Consolas", 10
        self.show_identity = True
        self.show_origin = True
        self.setMinimumSize(170, 90)
        self.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Expanding)
        self.setAccessibleName(tr("FC JUMP — прыжок авианосца"))
        self.tick()

    def set_state(self, state):
        self._state = dict(state or {})
        self.tick()

    def set_font_spec(self, family, size):
        self._family, self._size = family, size
        self.update()

    def view(self, now=None):
        return jump_view(self._state, now)

    def tick(self):
        view = self.view()
        label = ("≈ " if view["estimated"] else "") + tr(PHASE_LABELS.get(view["phase"], PHASE_LABELS["unknown"]))
        identity = " · ".join(filter(None, (view.get("name"), view.get("callsign"))))
        if not identity and view.get("carrier_id"):
            identity = f'FC {view["carrier_id"]}'
        route = f'{view.get("origin") or "—"} → {view.get("destination") or "—"}'
        lines = [identity, route, label, view["timer"], view.get("body") or ""]
        if view["estimated"]:
            lines.append(tr("Расчётная стадия: игра может изменить время перехода."))
        if view.get("status") == "arrived" and not view.get("arrival_estimated"):
            lines.append(tr("Прибытие подтверждено"))
        # Qt tooltips auto-detect rich text. Escape journal-provided names so
        # even an angle-bracket name cannot insert markup or external images.
        self.setToolTip("<qt>" + "<br>".join(escape(line) for line in lines if line) + "</qt>")
        self.setAccessibleDescription(" · ".join(filter(None, lines)))
        self.update()

    def paintEvent(self, event):  # noqa: N802 — Qt API
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        # Fit the full vector instrument, including text, even in the XS preset.
        scale = min(self.width() / 300.0, self.height() / 138.0)
        p.translate((self.width() - 300 * scale) / 2, (self.height() - 138 * scale) / 2)
        p.scale(scale, scale)
        p.setClipRect(QRectF(0, 0, 300, 138))
        view = self.view()
        phase = view["phase"]
        color = {"arrived": COLOR_GREEN_TEXT, "ready": COLOR_GREEN_TEXT,
                 "cooldown": COLOR_CYAN, "cancelled": COLOR_RED_TEXT,
                 "awaiting": COLOR_YELLOW, "unscheduled": COLOR_YELLOW}.get(
                     phase, COLOR_ACCENT if phase in PHASE_ORDER else COLOR_TEXT_MUTED)
        if phase in ("powering", "initiating", "countdown"):
            color = COLOR_YELLOW

        ring = QRectF(7, 8, 94, 94)
        p.setBrush(Qt.NoBrush)
        p.setPen(QPen(QColor(COLOR_LINE), 5))
        p.drawEllipse(ring)
        fraction = view["phase_progress"]
        if fraction is not None:
            p.setPen(QPen(QColor(color), 5, Qt.SolidLine, Qt.RoundCap))
            p.drawArc(ring, 90 * 16, -round(360 * 16 * fraction))
        elif phase in ("arrived", "ready"):
            p.setPen(QPen(QColor(color), 5))
            p.drawEllipse(ring)

        if phase in PHASE_ORDER[:-1] or phase in ("awaiting", "unscheduled"):
            self._text(p, QRectF(10, 37, 88, 34), view["timer"], color,
                       size=20 if len(view["timer"]) <= 5 else 14, bold=True, align=Qt.AlignCenter)
        else:
            # Check / cross / carrier silhouette are unambiguous even at a glance.
            p.setPen(QPen(QColor(color), 3, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
            if phase in ("arrived", "ready"):
                p.drawPolyline(QPolygonF([QPointF(36, 55), QPointF(49, 68), QPointF(73, 41)]))
            elif phase == "cancelled":
                p.drawLine(QPointF(41, 42), QPointF(67, 68))
                p.drawLine(QPointF(67, 42), QPointF(41, 68))
            else:
                self._carrier(p, 54, 55, color, large=True)

        if phase == "cooldown":
            # Small frost glyph distinguishes cooling without another text row.
            p.setPen(QPen(QColor(COLOR_CYAN), 1.5, Qt.SolidLine, Qt.RoundCap))
            for dx, dy in ((7, 0), (3.5, 6), (3.5, -6)):
                p.drawLine(QPointF(54 - dx, 85 - dy), QPointF(54 + dx, 85 + dy))

        if self.show_identity:
            identity = (view.get("callsign") or view.get("name") or
                        (f'FC {view["carrier_id"]}' if view.get("carrier_id") else "FLEET CARRIER"))
            self._text(p, QRectF(115, 6, 180, 18), identity, COLOR_TEXT_MUTED, size=9)
        self._text(p, QRectF(115, 28, 180, 29), view.get("destination") or "—",
                   COLOR_TEXT, size=14, bold=True)
        self._text(p, QRectF(115, 61, 180, 21),
                   ("≈ " if view["estimated"] else "") + tr(PHASE_LABELS.get(phase, PHASE_LABELS["unknown"])), color, size=9)
        if self.show_origin:
            self._text(p, QRectF(115, 84, 180, 18),
                       "← " + (view.get("origin") or view.get("system") or "—"),
                       COLOR_TEXT_MUTED, size=9)

        # One segment per phase: preparation -> transit -> cooling -> ready.
        # This is a sequence indicator, not a simulated path through space.
        left, right, y = 14.0, 286.0, 123.0
        gap = 3.0
        width = (right - left - gap * (len(PHASE_ORDER) - 1)) / len(PHASE_ORDER)
        active = view["stage_index"]
        for index in range(len(PHASE_ORDER)):
            filled = active is not None and index <= active
            shade = color if index == active else COLOR_TEXT_MUTED if filled else COLOR_LINE
            p.setPen(Qt.NoPen)
            p.setBrush(QColor(shade))
            p.drawRoundedRect(QRectF(left + index * (width + gap), y - 3, width, 6), 1, 1)
        if active is not None:
            self._carrier(p, left + active * (width + gap) + width / 2, y, color)
        p.end()

    def _text(self, painter, rect, text, color, *, size=10, bold=False, align=Qt.AlignVCenter):
        # The regular HUD font preference applies here too; elide, never overflow.
        font = hud_font(self._family, max(6, size + self._size - 10), bold=bold)
        painter.setFont(font)
        painter.setPen(QColor(color))
        text = QFontMetricsF(font).elidedText(str(text), Qt.ElideRight, rect.width())
        painter.drawText(rect, align, text)

    @staticmethod
    def _carrier(painter, x, y, color, large=False):
        painter.save()
        painter.translate(x, y)
        painter.scale(1.8 if large else 1, 1.8 if large else 1)
        painter.setPen(QPen(QColor(color), 1.2))
        painter.setBrush(QColor(COLOR_PANEL))
        # Angular flight deck and two side outriggers, deliberately iconographic.
        painter.drawPolygon(QPolygonF([QPointF(-12, -3), QPointF(7, -3), QPointF(13, 0),
                                        QPointF(7, 3), QPointF(-12, 3)]))
        painter.drawLine(QPointF(-7, -7), QPointF(5, -7))
        painter.drawLine(QPointF(-7, 7), QPointF(5, 7))
        painter.drawLine(QPointF(-3, -7), QPointF(-3, 7))
        painter.restore()


class CarrierJumpOverlay(HudWindow):
    def __init__(self, master, settings):
        super().__init__(master, "FC JUMP", settings.get("carrier_jump_x", 50),
                         settings.get("carrier_jump_y", 870),
                         settings.get("carrier_jump_width", 320),
                         settings.get("carrier_jump_height", 190), settings, "carrier_jump")
        self.purpose_label.hide()  # avoid repeating JUMP in a deliberately small header
        self.body.setContentsMargins(4, 3, 4, 3)
        self.canvas = CarrierJumpCanvas(self.content)
        self.body.addWidget(self.canvas)
        self._timer = QTimer(self)
        self._timer.setInterval(1000)
        self._timer.timeout.connect(self._tick)
        self.on_font_changed()
        self.apply_data_options()

    def update_jump(self, state):
        self.canvas.set_state(state)
        self._sync_timer()

    def _tick(self):
        self.canvas.tick()
        self._sync_timer()

    def _sync_timer(self):
        # No hidden-window animation, file reads, HTTP requests or manager-wide ticks.
        if self.isVisible() and self.canvas.view()["ticking"]:
            if not self._timer.isActive():
                self._timer.start()
        else:
            self._timer.stop()

    def showEvent(self, event):  # noqa: N802
        super().showEvent(event)
        self.canvas.tick()
        self._sync_timer()

    def hideEvent(self, event):  # noqa: N802
        self._timer.stop()
        super().hideEvent(event)

    def on_font_changed(self):
        if hasattr(self, "canvas"):
            self.canvas.set_font_spec(self._font_family, self._font_size)

    def apply_data_options(self):
        super().apply_data_options()
        if hasattr(self, "canvas"):
            self.canvas.show_identity = bool(self.settings.get("overlay_carrier_jump_identity", True))
            self.canvas.show_origin = bool(self.settings.get("overlay_carrier_jump_origin", True))
            self.canvas.update()
