"""
Honest scoring for lottery predictions.

Every score is shown next to what pure luck would give, because lottery draws are
random. One shared animal table is used (animal_number_predictor.ANIMAL_MAPPING).
"""

from __future__ import annotations

from typing import Any, Dict, Sequence

import numpy as np
from scipy import stats

from animal_number_predictor import get_animal_by_last_two_digits

ANIMAL_OF = np.array([get_animal_by_last_two_digits(n) for n in range(100)])
_SIZE = {a: int((ANIMAL_OF == a).sum()) for a in set(ANIMAL_OF.tolist())}

LAST2_CHANCE = 0.01                       # 1 number out of 100
ANIMAL_CHANCE_MAX = max(_SIZE.values()) / 100   # best possible pick by luck: 3%
LUCK_RANGE = 0.98


def to_digits(numbers: Sequence[str]) -> np.ndarray:
    """['012345', ...] -> int array of shape (n, 6)."""
    return np.array([[int(c) for c in str(n).zfill(6)] for n in numbers], dtype=int).reshape(-1, 6)


def last2(digits: np.ndarray) -> np.ndarray:
    return digits[:, -2] * 10 + digits[:, -1]


def animal_chance(last2_values: np.ndarray) -> np.ndarray:
    """Chance of each predicted animal by luck: 2% or 3%, depending on the animal."""
    return np.array([_SIZE[ANIMAL_OF[v]] / 100 for v in last2_values])


def compare_with_luck(hits: int, n: int, chance: float) -> Dict[str, Any]:
    """Compare a number of hits with what luck alone gives."""
    if n == 0:
        return {"hits": 0, "samples": 0, "acc_pct": 0.0, "luck_pct": round(chance * 100, 2),
                "luck_hits": 0.0, "luck_low": 0, "luck_high": 0, "verdict": "no_data"}
    # The range luck stays inside about 98 times out of 100
    low, high = stats.binom.interval(LUCK_RANGE, n, chance)
    verdict = "above_luck" if hits > high else "below_luck" if hits < low else "same_as_luck"
    return {
        "hits": int(hits), "samples": int(n), "acc_pct": round(hits / n * 100, 1),
        "luck_pct": round(chance * 100, 2), "luck_hits": round(n * chance, 1),
        "luck_low": int(low), "luck_high": int(high), "verdict": verdict,
    }


def score(pred: np.ndarray, actual: np.ndarray) -> Dict[str, Any]:
    """Score 6-digit predictions, one per draw."""
    n = len(actual)
    if n == 0:
        return {"samples": 0, "animal": compare_with_luck(0, 0, ANIMAL_CHANCE_MAX),
                "last2": compare_with_luck(0, 0, LAST2_CHANCE), "exact_hits": 0,
                "animal_match": [], "last2_match": [], "exact_match": []}
    p2, a2 = last2(pred), last2(actual)
    animal = ANIMAL_OF[p2] == ANIMAL_OF[a2]
    two = p2 == a2
    exact = (pred == actual).all(axis=1)
    return {
        "samples": n,
        "animal": compare_with_luck(int(animal.sum()), n, float(animal_chance(p2).mean())),
        "last2": compare_with_luck(int(two.sum()), n, LAST2_CHANCE),
        "exact_hits": int(exact.sum()),
        "animal_match": animal.tolist(), "last2_match": two.tolist(), "exact_match": exact.tolist(),
    }
