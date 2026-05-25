"""Reality Passphrase: cup → tv → dog."""

from __future__ import annotations

UNLOCK_SEQUENCE = ["cup", "tv", "dog"]

CLASS_ALIASES: dict[str, str] = {
    "mug": "cup",
    "coffee cup": "cup",
    "monitor": "tv",
    "tvmonitor": "tv",
    "tv monitor": "tv",
    "television": "tv",
    "screen": "tv",
    "puppy": "dog",
    "wine glass": "cup",  # not in sequence but normalize
}


def normalize_class(name: str) -> str:
    n = name.strip().lower()
    return CLASS_ALIASES.get(n, n)


class SequenceUnlock:
    def __init__(self, sequence: list[str] | None = None):
        self.sequence = sequence or UNLOCK_SEQUENCE.copy()
        self.buffer: list[str] = []
        self.unlocked = False

    def reset(self) -> None:
        self.buffer.clear()
        self.unlocked = False

    def progress(self) -> int:
        if self.unlocked:
            return len(self.sequence)
        # Count matching prefix
        n = 0
        for i, expected in enumerate(self.sequence):
            if i < len(self.buffer) and self.buffer[i] == expected:
                n += 1
            else:
                break
        return n

    def confirm_selection(self, class_name: str) -> dict | None:
        """Append selection; return unlock event dict if sequence completed."""
        if self.unlocked:
            return None
        normalized = normalize_class(class_name)
        if normalized not in self.sequence:
            return None

        expected_idx = len(self.buffer)
        if expected_idx >= len(self.sequence):
            return None

        expected = self.sequence[expected_idx]
        if normalized != expected:
            # Wrong step — reset buffer but accept if this is step 0 object
            if normalized == self.sequence[0]:
                self.buffer = [normalized]
            else:
                self.buffer = []
                if normalized == self.sequence[0]:
                    self.buffer = [normalized]
            return None

        self.buffer.append(normalized)
        if len(self.buffer) == len(self.sequence):
            self.unlocked = True
            return {
                "decision": "UNLOCKED",
                "reason": "enterprise_mode_unlocked",
                "sequence": self.sequence.copy(),
                "message": "ENTERPRISE MODE UNLOCKED — Reality Passphrase accepted.",
            }
        return None
