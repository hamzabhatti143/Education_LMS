import re
from pathlib import Path


# Required column canonical names and their accepted aliases
REQUIRED_COLUMNS = {
    "full_name": {"student name", "name", "full name", "student_name"},
    "roll_no":   {"roll no", "roll_no", "rollno", "roll number", "roll_number"},
    "class_name": {"class", "class name", "class_name", "grade"},
}

# Loose pattern: "Class 9", "9A", "Grade 10", "10-B", etc.
CLASS_PATTERN = re.compile(r"^(class\s*)?[\w\d][\w\d\-]*$", re.IGNORECASE)


class ExcelParser:

    def parse_students(self, file_path: str) -> dict:
        try:
            import pandas as pd
        except ImportError:
            return {"error": "pandas not installed. Run: pip install pandas openpyxl"}

        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": f"File not found: {file_path}"}

            df = self._read_file(pd, path)
            if df is None:
                return {"error": f"Unsupported file type: {path.suffix}"}

            # Map actual column names → canonical names
            col_map, missing = self._map_columns(df.columns.tolist())
            if missing:
                return {
                    "students": [],
                    "total_count": 0,
                    "errors": [f"Missing required column(s): {', '.join(missing)}"],
                    "is_valid": False,
                }

            # Rename to canonical names and drop unneeded columns
            df = df.rename(columns=col_map)[list(REQUIRED_COLUMNS.keys())]

            # Strip whitespace on all string columns
            for col in df.columns:
                df[col] = df[col].astype(str).str.strip()

            # Remove fully empty rows
            df = df.replace("nan", "").replace("None", "")
            df = df[~(df == "").all(axis=1)].reset_index(drop=True)

            students = []
            errors = []

            for idx, row in df.iterrows():
                row_errors = self.validate_row(row)
                if row_errors:
                    errors.append({"row": idx + 2, "issues": row_errors})  # +2 for header + 1-index
                else:
                    students.append({
                        "full_name":  row["full_name"],
                        "roll_no":    row["roll_no"],
                        "class_name": row["class_name"],
                    })

            return {
                "students":    students,
                "total_count": len(students),
                "errors":      errors,
                "is_valid":    len(errors) == 0,
            }

        except Exception as exc:
            return {"error": str(exc)}

    def validate_row(self, row) -> list[str]:
        issues = []

        name = str(row.get("full_name", "")).strip()
        roll = str(row.get("roll_no", "")).strip()
        cls  = str(row.get("class_name", "")).strip()

        if not name or name.lower() in ("nan", "none"):
            issues.append("Student name is empty")
        elif len(name) < 2:
            issues.append("Student name too short")

        if not roll or roll.lower() in ("nan", "none"):
            issues.append("Roll number is empty")

        if not cls or cls.lower() in ("nan", "none"):
            issues.append("Class is empty")
        elif not CLASS_PATTERN.match(cls):
            issues.append(f"Class '{cls}' does not match expected format (e.g. Class 9, 10-A)")

        return issues

    # ------------------------------------------------------------------

    @staticmethod
    def _read_file(pd, path: Path):
        suffix = path.suffix.lower()
        if suffix in (".xlsx", ".xls"):
            return pd.read_excel(str(path), engine="openpyxl", dtype=str)
        if suffix == ".csv":
            return pd.read_csv(str(path), dtype=str)
        return None

    @staticmethod
    def _map_columns(columns: list[str]) -> tuple[dict, list[str]]:
        """Return (rename_map, missing_canonical_names)."""
        lower_to_actual = {c.strip().lower(): c for c in columns}
        col_map: dict[str, str] = {}
        missing: list[str] = []

        for canonical, aliases in REQUIRED_COLUMNS.items():
            matched = next((lower_to_actual[a] for a in aliases if a in lower_to_actual), None)
            if matched:
                col_map[matched] = canonical
            else:
                missing.append(canonical)

        return col_map, missing
