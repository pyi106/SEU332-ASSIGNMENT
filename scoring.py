"""
Risk-type scoring rule (the SAME rule is used by the survey page, index.html).
Uses ONLY the Part A answers P1, P2, P3, P4, P9. Never uses the hidden H questions.
"""
TYPES = ["Risk-averse", "Risk-neutral", "Risk-seeking", "Loss-averse"]

# Prototype answer pattern of each type, in this order:
# [P1 risk willingness (0-1), P2 takes favourable gamble, P3 accepts coin flip,
#  P4 takes unfavourable gamble, P9 protect-what-I-have (0-1)]
PROTOTYPES = {
    "Risk-averse":  [0.2, 0, 0, 0, 0.8],
    "Risk-neutral": [0.5, 1, 1, 0, 0.5],
    "Risk-seeking": [0.9, 1, 1, 1, 0.2],
    "Loss-averse":  [0.4, 1, 0, 0, 0.9],
}
POWER = 4  # higher = sharper percentages

def answers_to_vector(a):
    return [
        float(a["P1"]) / 10,
        1 if a["P2"] == "gamble" else 0,
        1 if a["P3"] == "yes" else 0,
        1 if a["P4"] == "gamble" else 0,
        (float(a["P9"]) - 1) / 4,
    ]

def risk_profile(a):
    x = answers_to_vector(a)
    sim = {t: 1 - sum(abs(xi - pi) for xi, pi in zip(x, p)) / len(x) for t, p in PROTOTYPES.items()}
    w = {t: s ** POWER for t, s in sim.items()}
    tot = sum(w.values())
    pct = {t: 100 * w[t] / tot for t in TYPES}
    top = max(TYPES, key=lambda t: pct[t])
    return top, pct

if __name__ == "__main__":
    tests = {
     "pure averse":  dict(P1=2,P2="sure",P3="no",P4="sure",P9=4),
     "pure neutral": dict(P1=5,P2="gamble",P3="yes",P4="sure",P9=3),
     "pure seeking": dict(P1=9,P2="gamble",P3="yes",P4="gamble",P9=1),
     "pure loss":    dict(P1=4,P2="gamble",P3="no",P4="sure",P9=5),
     "mixed":        dict(P1=6,P2="gamble",P3="no",P4="sure",P9=3),
     "mid":          dict(P1=5,P2="sure",P3="yes",P4="sure",P9=3),
    }
    for k,v in tests.items():
        top,p=risk_profile(v); print(k.ljust(13),top.ljust(13),{t:round(p[t]) for t in TYPES})


# ---------------------------------------------------------------
# Load the readable Google Sheet (downloaded as CSV) for Python
# ---------------------------------------------------------------
def load_responses(csv_path):
    """Read the Google Sheet CSV and return a DataFrame with short column names
    (P1..P10, H1..H6) and short values ('sure', 'gamble', 'yes', 'no'),
    plus the risk type and percentages calculated here in Python."""
    import pandas as pd
    df = pd.read_csv(csv_path)
    rename = {}
    for c in df.columns:
        key = c.split(" ")[0]
        if key in [f"P{i}" for i in range(1, 11)] + [f"H{i}" for i in range(1, 7)]:
            rename[c] = key
    rename.update({"Timestamp": "timestamp", "Respondent ID": "respondent_id",
                   "Age group": "age_group", "Gender (optional)": "gender", "Field of study": "field"})
    df = df.rename(columns=rename)
    short = {"sure thing": "sure", "gamble": "gamble", "yes": "yes", "no": "no"}
    for c in ["P2", "P3", "P4", "H4"]:
        df[c] = df[c].astype(str).str.strip().str.lower().map(short)
    results = [risk_profile(row) for _, row in df.iterrows()]
    df["risk_type"] = [r[0] for r in results]
    for t in TYPES:
        df[t + "_pct"] = [r[1][t] for r in results]
    return df
