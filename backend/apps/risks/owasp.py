"""OWASP Risk Rating.

Sixteen factors, each 0 to 9, in four groups. Likelihood is the mean of the
eight threat agent and vulnerability factors, impact the mean of the eight
technical and business ones, each rounded to one decimal and put in OWASP's
bands: below 3 low, below 6 medium, else high. The level comes from its matrix.

The factors are stored as OWASP writes them, a vector such as
``SL:5/M:9/O:7/S:9/ED:7/EE:5/A:6/ID:3/LC:7/LI:5/LAV:1/LAC:7/FD:3/RD:5/NC:5/PV:7``.
"""

from dataclasses import dataclass

GROUPS = {
    "threat_agent": ("skill_level", "motive", "opportunity", "size"),
    "vulnerability": (
        "ease_of_discovery",
        "ease_of_exploit",
        "awareness",
        "intrusion_detection",
    ),
    "technical_impact": (
        "loss_of_confidentiality",
        "loss_of_integrity",
        "loss_of_availability",
        "loss_of_accountability",
    ),
    "business_impact": (
        "financial_damage",
        "reputation_damage",
        "non_compliance",
        "privacy_violation",
    ),
}
LIKELIHOOD_GROUPS = ("threat_agent", "vulnerability")
IMPACT_GROUPS = ("technical_impact", "business_impact")

GROUP_LABELS = {
    "threat_agent": "Threat agent factors",
    "vulnerability": "Vulnerability factors",
    "technical_impact": "Technical impact factors",
    "business_impact": "Business impact factors",
}

# OWASP's option labels at the values the methodology names; other values are
# in between.
FIELD_LABELS = {
    "skill_level": {
        1: "No technical skills",
        3: "Some technical skills",
        5: "Advanced computer user",
        6: "Network and programming skills",
        9: "Security penetration skills",
    },
    "motive": {1: "Low or no reward", 4: "Possible reward", 9: "High reward"},
    "opportunity": {
        0: "Full access or expensive resources required",
        4: "Special access or resources required",
        7: "Some access or resources required",
        9: "No access or resources required",
    },
    "size": {
        2: "Developers or system administrators",
        4: "Intranet users",
        5: "Partners",
        6: "Authenticated users",
        9: "Anonymous Internet users",
    },
    "ease_of_discovery": {
        1: "Practically impossible",
        3: "Difficult",
        7: "Easy",
        9: "Automated tools available",
    },
    "ease_of_exploit": {
        1: "Theoretical",
        3: "Difficult",
        5: "Easy",
        9: "Automated tools available",
    },
    "awareness": {1: "Unknown", 4: "Hidden", 6: "Obvious", 9: "Public knowledge"},
    "intrusion_detection": {
        1: "Active detection in application",
        3: "Logged and reviewed",
        8: "Logged without review",
        9: "Not logged",
    },
    "loss_of_confidentiality": {
        2: "Minimal non-sensitive data disclosed",
        6: "Minimal critical data disclosed",
        7: "Extensive non-sensitive data disclosed",
        9: "All data disclosed",
    },
    "loss_of_integrity": {
        1: "Minimal slightly corrupt data",
        3: "Minimal seriously corrupt data",
        5: "Extensive slightly corrupt data",
        7: "Extensive seriously corrupt data",
        9: "All data totally corrupt",
    },
    "loss_of_availability": {
        1: "Minimal secondary services interrupted",
        5: "Minimal primary services interrupted",
        7: "Extensive primary services interrupted",
        9: "All services completely lost",
    },
    "loss_of_accountability": {
        1: "Fully traceable",
        7: "Possibly traceable",
        9: "Completely anonymous",
    },
    "financial_damage": {
        1: "Less than the cost to fix",
        3: "Minor effect on annual profit",
        7: "Significant effect on annual profit",
        9: "Bankruptcy",
    },
    "reputation_damage": {
        1: "Minimal damage",
        4: "Loss of major accounts",
        5: "Loss of goodwill",
        9: "Brand damage",
    },
    "non_compliance": {
        2: "Minor violation",
        5: "Clear violation",
        7: "High profile violation",
    },
    "privacy_violation": {
        3: "One individual",
        5: "Hundreds of people",
        7: "Thousands of people",
        9: "Millions of people",
    },
}

# How OWASP's calculator abbreviates each factor, in the order of the vector.
ABBREVIATIONS = {
    "skill_level": "SL",
    "motive": "M",
    "opportunity": "O",
    "size": "S",
    "ease_of_discovery": "ED",
    "ease_of_exploit": "EE",
    "awareness": "A",
    "intrusion_detection": "ID",
    "loss_of_confidentiality": "LC",
    "loss_of_integrity": "LI",
    "loss_of_availability": "LAV",
    "loss_of_accountability": "LAC",
    "financial_damage": "FD",
    "reputation_damage": "RD",
    "non_compliance": "NC",
    "privacy_violation": "PV",
}
MATRIX = {
    ("low", "low"): "negligible",
    ("low", "medium"): "low",
    ("low", "high"): "medium",
    ("medium", "low"): "low",
    ("medium", "medium"): "medium",
    ("medium", "high"): "high",
    ("high", "low"): "medium",
    ("high", "medium"): "high",
    ("high", "high"): "critical",
}


def band_of(score: float) -> str:
    if score < 3:
        return "low"
    if score < 6:
        return "medium"
    return "high"


def factors_of(vector: str) -> dict[str, int]:
    """The factors of a vector. Raises ``ValueError`` unless it has all sixteen."""
    names = {short: name for name, short in ABBREVIATIONS.items()}
    factors = {}
    for part in vector.split("/"):
        short, _, value = part.partition(":")
        if short not in names or names[short] in factors or value not in "0123456789":
            raise ValueError(f"'{part}' is not a factor of an OWASP vector.")
        if len(value) != 1:
            raise ValueError(f"{short} needs a value from 0 to 9.")
        factors[names[short]] = int(value)
    missing = [short for short, name in names.items() if name not in factors]
    if missing:
        raise ValueError(f"The OWASP vector has no {', '.join(missing)}.")
    return factors


@dataclass(frozen=True)
class OwaspScore:
    likelihood: float
    impact: float

    @property
    def likelihood_band(self) -> str:
        return band_of(self.likelihood)

    @property
    def impact_band(self) -> str:
        return band_of(self.impact)

    @property
    def level(self) -> str:
        return MATRIX[(self.likelihood_band, self.impact_band)]

    def after_controls(self, share: float) -> "OwaspScore":
        """Controls lower the likelihood; the impact stays."""
        return OwaspScore(round(self.likelihood * (1 - share), 1), self.impact)


def score_of(vector: str) -> OwaspScore:
    factors = factors_of(vector)

    def mean(groups) -> float:
        values = [factors[name] for group in groups for name in GROUPS[group]]
        return round(sum(values) / len(values), 1)

    return OwaspScore(mean(LIKELIHOOD_GROUPS), mean(IMPACT_GROUPS))


def form_fields() -> list[dict]:
    """The groups and factors, with OWASP's words, for the rating form."""
    return [
        {
            "group": group,
            "label": GROUP_LABELS[group],
            "factors": [
                {
                    "name": name,
                    "abbreviation": ABBREVIATIONS[name],
                    "label": name.replace("_", " ").capitalize(),
                    "options": [
                        {"value": value, "label": FIELD_LABELS[name].get(value, "")}
                        for value in range(10)
                    ],
                }
                for name in names
            ],
        }
        for group, names in GROUPS.items()
    ]
