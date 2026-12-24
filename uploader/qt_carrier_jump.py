"""Compact vector FC jump HUD; only its visible countdown ticks once a second."""
from __future__ import annotations

from html import escape

from PySide6.QtCore import QEvent, QPointF, QRectF, Qt, QTimer
from PySide6.QtGui import QColor, QFontMetricsF, QPainter, QPen, QPolygonF
from PySide6.QtWidgets import QWidget, QSizePolicy, QToolTip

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


# Normalised 20×20 vector strokes, not font/emoji glyphs. Distinct silhouettes
# remain available on Windows and at XS even without a symbol font.
PHASE_ICONS = {
    "unknown": (((6, 6), (6, 4), (14, 4), (14, 9), (10, 12), (10, 14)), ((10, 17), (10, 18))),
    "idle": (((6, 4), (6, 16)), ((14, 4), (14, 16))),
    "scheduled": (((4, 3), (16, 3), (16, 17), (4, 17), (4, 3)), ((4, 7), (16, 7)), ((7, 1), (7, 4)), ((13, 1), (13, 4))),
    "unscheduled": (((4, 3), (16, 3), (16, 17), (4, 17), (4, 3)), ((4, 7), (16, 7)), ((10, 9), (10, 12)), ((10, 15), (10, 16))),
    "awaiting": (((4, 3), (16, 3)), ((4, 17), (16, 17)), ((5, 3), (5, 6), (15, 14), (15, 17)), ((15, 3), (15, 6), (5, 14), (5, 17))),
    "cancelled": (((4, 4), (16, 16)), ((16, 4), (4, 16))),
    "arrived": (((3, 10), (8, 15), (17, 5)), ((3, 18), (17, 18))),
    "committed": (((3, 16), (3, 5), (10, 5)), ((6, 10), (17, 10)), ((12, 5), (17, 10), (12, 15))),
    "lockdown": (((4, 9), (16, 9), (16, 18), (4, 18), (4, 9)), ((6, 9), (6, 3), (14, 3), (14, 9)), ((10, 12), (10, 15))),
    "securing": (((2, 3), (6, 3), (6, 17), (2, 17)), ((18, 3), (14, 3), (14, 17), (18, 17)), ((6, 10), (14, 10))),
    "powering": (((11, 1), (4, 11), (10, 11), (8, 19), (16, 8), (10, 8), (11, 1)),),
    "initiating": (((4, 2), (17, 10), (4, 18), (4, 2)),),
    "countdown": (((5, 1), (15, 1)), ((10, 1), (10, 4)), ((15, 5), (18, 2)), ((5, 5), (15, 5), (18, 10), (15, 17), (5, 17), (2, 10), (5, 5)), ((10, 7), (10, 11), (13, 13))),
    "entering": (((15, 2), (18, 2), (18, 18), (15, 18)), ((2, 10), (13, 10)), ((8, 5), (13, 10), (8, 15))),
    "traversing": (((2, 4), (8, 10), (2, 16)), ((8, 4), (14, 10), (8, 16)), ((14, 4), (20, 10), (14, 16))),
    "exiting": (((5, 2), (2, 2), (2, 18), (5, 18)), ((7, 10), (18, 10)), ((13, 5), (18, 10), (13, 15))),
    "cooldown": (((10, 1), (10, 19)), ((2, 5), (18, 15)), ((2, 15), (18, 5)), ((7, 3), (10, 6), (13, 3)), ((7, 17), (10, 14), (13, 17))),
    "ready": (((3, 10), (8, 15), (17, 5)),),
}

# More compact instrument; saved outer window geometry is deliberately untouched.
INSTRUMENT_WIDTH = 300.0
INSTRUMENT_HEIGHT = 126.0
PHASE_RAIL_Y = 113.0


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

    def _rail_phase_at(self, position):
        """Hit-test in the same centred/scaled coordinates used for painting."""
        scale = min(self.width() / INSTRUMENT_WIDTH, self.height() / INSTRUMENT_HEIGHT)
        if scale <= 0:
            return None
        x = (position.x() - (self.width() - INSTRUMENT_WIDTH * scale) / 2) / scale
        y = (position.y() - (self.height() - INSTRUMENT_HEIGHT * scale) / 2) / scale
        step = 272.0 / (len(PHASE_ORDER) - 1)
        index = round((x - 14) / step)
        if (0 <= index < len(PHASE_ORDER) and abs(x - (14 + index * step)) <= 10
                and abs(y - PHASE_RAIL_Y) <= 10):
            return PHASE_ORDER[index]
        return None

    def event(self, event):
        if event.type() == QEvent.ToolTip:
            phase = self._rail_phase_at(event.pos())
            if phase is not None:
                label = tr(PHASE_LABELS[phase])
                if phase != "scheduled":
                    label = "≈ " + label + " · " + tr("Расчётная стадия: игра может изменить время перехода.")
                QToolTip.showText(event.globalPos(), "<qt>" + escape(label) + "</qt>", self)
                return True
        return super().event(event)

    def paintEvent(self, event):  # noqa: N802 — Qt API
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        # Fit the full vector instrument, including text, even in the XS preset.
        scale = min(self.width() / INSTRUMENT_WIDTH, self.height() / INSTRUMENT_HEIGHT)
        p.translate((self.width() - INSTRUMENT_WIDTH * scale) / 2,
                    (self.height() - INSTRUMENT_HEIGHT * scale) / 2)
        p.scale(scale, scale)
        p.setClipRect(QRectF(0, 0, INSTRUMENT_WIDTH, INSTRUMENT_HEIGHT))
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
        # Current stage is a vector symbol, never a translated text row.
        # Keep the estimate marker visible, not hidden only in the tooltip.
        self._phase_icon(p, 127, 88, phase, color, size=22)
        if view["estimated"]:
            self._text(p, QRectF(146, 77, 24, 22), "≈", color, size=14)
        if self.show_origin:
            self._text(p, QRectF(115, 59, 180, 18),
                       "← " + (view.get("origin") or view.get("system") or "—"),
                       COLOR_TEXT_MUTED, size=9)

        # Every stage has its own icon; underline the current one so the
        # sequence remains legible without relying on colour alone.
        left, right, y = 14.0, 286.0, PHASE_RAIL_Y
        step = (right - left) / (len(PHASE_ORDER) - 1)
        active = view["stage_index"]
        for index, stage in enumerate(PHASE_ORDER):
            filled = active is not None and index <= active
            shade = color if index == active else COLOR_TEXT_MUTED if filled else COLOR_LINE
            x = left + index * step
            self._phase_icon(p, x, y, stage, shade, size=14)
            if index == active:
                p.setPen(QPen(QColor(color), 2, Qt.SolidLine, Qt.RoundCap))
                p.drawLine(QPointF(x - 6, y + 10), QPointF(x + 6, y + 10))
        p.end()

    @staticmethod
    def _phase_icon(painter, x, y, phase, color, size=20):
        painter.save()
        painter.translate(x - size / 2, y - size / 2)
        painter.scale(size / 20, size / 20)
        painter.setBrush(Qt.NoBrush)
        painter.setPen(QPen(QColor(color), 1.6, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
        for stroke in PHASE_ICONS.get(phase, PHASE_ICONS["unknown"]):
            painter.drawPolyline(QPolygonF([QPointF(px, py) for px, py in stroke]))
        painter.restore()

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
