import csv
import io
import json
import os
import secrets
import sqlite3
from datetime import datetime
from functools import wraps

from flask import (
    Flask,
    Response,
    flash,
    g,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

# ------------------------------------------------------------------------------
# Basic App Setup
# ------------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "equipment_dept.db")
SECRET_FILE = os.path.join(BASE_DIR, ".secret_key")
UPLOAD_FOLDER = os.path.join(BASE_DIR, "static", "uploads")
ALLOWED_IMAGE_EXTS = {"png", "jpg", "jpeg", "webp", "gif"}
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def save_uploaded_image(file_storage):
    """Save an uploaded material image safely and return its filename, or '' if none."""
    if not file_storage or not file_storage.filename:
        return ""
    ext = file_storage.filename.rsplit(".", 1)[-1].lower() if "." in file_storage.filename else ""
    if ext not in ALLOWED_IMAGE_EXTS:
        return None
    filename = f"mat_{secrets.token_hex(8)}.{ext}"
    file_storage.save(os.path.join(UPLOAD_FOLDER, filename))
    return filename


def remove_uploaded_image(filename):
    """Delete an uploaded material image file if it exists inside UPLOAD_FOLDER."""
    if not filename:
        return
    safe_name = os.path.basename(filename)
    path = os.path.join(UPLOAD_FOLDER, safe_name)
    if os.path.isfile(path):
        try:
            os.remove(path)
        except OSError:
            pass


def load_secret_key():
    """Load SECRET_KEY from environment or create a local random key file."""
    env_key = os.environ.get("SECRET_KEY")
    if env_key:
        return env_key
    if os.path.exists(SECRET_FILE):
        with open(SECRET_FILE, "r", encoding="utf-8") as f:
            return f.read().strip()
    key = secrets.token_hex(32)
    with open(SECRET_FILE, "w", encoding="utf-8") as f:
        f.write(key)
    return key


app = Flask(__name__)
app.config["SECRET_KEY"] = load_secret_key()
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

ROLES = [
    "Super Admin",
    "Engineer",
    "Equipment Incharge",
    "Area Incharge",
    "Line Leader",
    "Line Engineer",
    "Store Keeper",
]

EQUIPMENT_STATUSES = [
    "Operational",
    "Under Maintenance",
    "Calibration Due",
    "Standby",
    "Decommissioned",
]

PRIORITIES = ["Normal", "Critical"]

INVENTORY_CATEGORIES = [
    "Asset",
    "Consumable",
    "General Spare",
    "JIG",
    "Machine Spare",
    "Stationary",
    "Testing Board",
    "Tools and Accessories",
]

ROLE_MODULES = {
    "Super Admin": {
        "overview",
        "plant_master",
        "requests",
        "inventory",
        "users",
        "audit_log",
        "admin_settings",
    },
    "Engineer": {"overview", "plant_master", "requests", "inventory", "users", "audit_log"},
    "Equipment Incharge": {"overview", "plant_master", "requests", "inventory", "audit_log"},
    "Area Incharge": {"overview", "plant_master", "requests"},
    "Line Leader": {"overview", "requests"},
    "Line Engineer": {"overview", "requests"},
    "Store Keeper": {"overview", "requests", "inventory"},
}


# ------------------------------------------------------------------------------
# Database Helpers
# ------------------------------------------------------------------------------
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(exception):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def now_text():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def today_text():
    return datetime.now().strftime("%Y-%m-%d")


def init_db():
    """Create tables and starter records if the database is empty."""
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    cur = db.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            site_title TEXT NOT NULL,
            department_name TEXT NOT NULL,
            footer_text TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            employee_id TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            department TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS equipment (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            machine_code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            shed TEXT NOT NULL,
            line TEXT NOT NULL,
            category TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Operational',
            last_pm_date TEXT DEFAULT '',
            next_pm_date TEXT DEFAULT '',
            pm_notes TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS inventory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            part_code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            rack_location TEXT DEFAULT '',
            unit TEXT DEFAULT 'Nos',
            current_stock INTEGER NOT NULL DEFAULT 0,
            minimum_stock INTEGER NOT NULL DEFAULT 5,
            image_filename TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS stock_transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            inventory_id INTEGER NOT NULL,
            part_code TEXT NOT NULL,
            material_name TEXT NOT NULL,
            tx_type TEXT NOT NULL,
            qty INTEGER NOT NULL,
            remarks TEXT DEFAULT '',
            actor_name TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (inventory_id) REFERENCES inventory (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS material_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            req_code TEXT UNIQUE NOT NULL,
            material_name TEXT NOT NULL,
            part_code TEXT DEFAULT '',
            requested_qty INTEGER NOT NULL,
            priority TEXT NOT NULL DEFAULT 'Normal',
            shed TEXT NOT NULL,
            production_line TEXT NOT NULL,
            reason TEXT DEFAULT '',
            requester_name TEXT NOT NULL,
            requester_id INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending Store Review',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_name TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            module TEXT NOT NULL,
            action TEXT NOT NULL,
            entity_id TEXT DEFAULT '',
            details TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );
        """
    )

    # Seed settings
    if cur.execute("SELECT COUNT(*) FROM settings").fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO settings (id, site_title, department_name, footer_text)
            VALUES (1, ?, ?, ?)
            """,
            (
                "AIL Dixon Technologies",
                "Equipment Engineering & Automation Department",
                "© 2026 AIL Dixon Technologies India Ltd. All Rights Reserved.",
            ),
        )

    # Seed starter users (change default passwords after first login)
    if cur.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        default_pw = os.environ.get("DEFAULT_USER_PASSWORD", "dixon123")
        pw_hash = generate_password_hash(default_pw)
        starter_users = [
            ("superadmin", "EMP-001", "Rajesh Verma", "Super Admin", "Equipment Engineering"),
            ("pavan.engineer", "EMP-102", "Pavan Raghavan", "Engineer", "Equipment Engineering"),
            ("vikram.incharge", "EMP-020", "Vikram Rathore", "Equipment Incharge", "Equipment Engineering"),
            ("store.keeper", "EMP-055", "Manoj Sharma", "Store Keeper", "Central Store"),
        ]
        for username, emp_id, name, role, dept in starter_users:
            cur.execute(
                """
                INSERT INTO users (username, employee_id, name, role, department, password_hash, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (username, emp_id, name, role, dept, pw_hash, now_text()),
            )

    # Seed starter equipment
    if cur.execute("SELECT COUNT(*) FROM equipment").fetchone()[0] == 0:
        starter_equipment = [
            ("EQ-001", "SMT Pick & Place M1", "Shed 1", "Line 1", "SMT", "Operational", "2026-12-01", "2027-01-01", "All nozzles cleaned"),
            ("EQ-002", "Reflow Oven R1", "Shed 1", "Line 1", "SMT", "Operational", "2026-12-05", "2027-01-05", "Thermal profile checked"),
            ("EQ-003", "AOI Vision Tester", "Shed 1", "Line 3", "Inspection", "Calibration Due", "2026-11-20", "2026-12-20", "Camera focus calibration due"),
            ("EQ-004", "Auto Screw Driver", "Shed 3", "Line 5", "Assembly", "Under Maintenance", "2026-12-10", "2027-01-10", "Torque bit replacement"),
            ("EQ-005", "Laser Marking Machine", "Shed 4", "Line 2", "Packaging", "Operational", "2026-12-12", "2027-01-12", "Lens cleaned"),
        ]
        cur.executemany(
            """
            INSERT INTO equipment (machine_code, name, shed, line, category, status, last_pm_date, next_pm_date, pm_notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            starter_equipment,
        )

    # Safe migration for existing databases created before image_filename existed
    inv_cols = [r["name"] for r in cur.execute("PRAGMA table_info(inventory)").fetchall()]
    if "image_filename" not in inv_cols:
        cur.execute("ALTER TABLE inventory ADD COLUMN image_filename TEXT DEFAULT ''")

    # Seed starter inventory
    if cur.execute("SELECT COUNT(*) FROM inventory").fetchone()[0] == 0:
        starter_items = [
            ("SP-101", "SMT Nozzle 0402", "SMT Spares", "Rack A-1", "Nos", 12, 10),
            ("SP-102", "Conveyor Belt 450mm", "Mechanical", "Rack B-3", "Nos", 2, 5),
            ("SP-103", "Servo Motor Cable", "Electrical", "Rack C-2", "Nos", 8, 4),
            ("SP-104", "Screw Bit PH1", "Assembly", "Rack D-1", "Nos", 3, 10),
            ("SP-105", "Proximity Sensor PNP", "Sensors", "Rack C-4", "Nos", 15, 6),
        ]
        cur.executemany(
            """
            INSERT INTO inventory (part_code, name, category, rack_location, unit, current_stock, minimum_stock)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            starter_items,
        )

        # Starter transactions so the dashboard immediately shows real movement
        cur.execute(
            """
            INSERT INTO stock_transactions (inventory_id, part_code, material_name, tx_type, qty, remarks, actor_name, created_at)
            VALUES
            (1, 'SP-101', 'SMT Nozzle 0402', 'OUT', 8, 'Line 1 nozzle change', 'Manoj Sharma', ?),
            (4, 'SP-104', 'Screw Bit PH1', 'OUT', 12, 'Shed 3 assembly replacement', 'Manoj Sharma', ?),
            (2, 'SP-102', 'Conveyor Belt 450mm', 'OUT', 3, 'Line 3 belt wear', 'Manoj Sharma', ?),
            (5, 'SP-105', 'Proximity Sensor PNP', 'OUT', 1, 'Routine replacement', 'Manoj Sharma', ?)
            """,
            (now_text(), now_text(), now_text(), now_text()),
        )

    # Seed one sample material request
    if cur.execute("SELECT COUNT(*) FROM material_requests").fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO material_requests
            (req_code, material_name, part_code, requested_qty, priority, shed, production_line, reason, requester_name, requester_id, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "REQ-1001",
                "Screw Bit PH1",
                "SP-104",
                5,
                "Critical",
                "Shed 3",
                "Line 5",
                "Worn screw bits on assembly station",
                "Pavan Raghavan",
                2,
                "Pending Store Review",
                now_text(),
            ),
        )

    db.commit()
    db.close()


def add_audit(module, action, entity_id="", details=""):
    user = g.get("user")
    actor_name = user["name"] if user else "System"
    actor_role = user["role"] if user else "System"
    db = get_db()
    db.execute(
        """
        INSERT INTO audit_log (actor_name, actor_role, module, action, entity_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (actor_name, actor_role, module, action, str(entity_id), details, now_text()),
    )
    db.commit()


# ------------------------------------------------------------------------------
# Security, Auth & Template Helpers
# ------------------------------------------------------------------------------
def get_csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_hex(16)
    return session["csrf_token"]


def verify_csrf():
    sent = request.form.get("csrf_token", "")
    expected = session.get("csrf_token", "")
    if not expected or not secrets.compare_digest(sent, expected):
        flash("Form session expired. Please try again.", "error")
        return False
    return True


def can_access(module_name):
    user = g.get("user")
    if not user:
        return False
    return module_name in ROLE_MODULES.get(user["role"], {"overview"})


@app.before_request
def load_current_context():
    db = get_db()
    g.settings = db.execute("SELECT * FROM settings WHERE id = 1").fetchone()
    g.user = None
    user_id = session.get("user_id")
    if user_id:
        row = db.execute(
            "SELECT * FROM users WHERE id = ? AND is_active = 1", (user_id,)
        ).fetchone()
        if row:
            g.user = row
        else:
            session.clear()


@app.context_processor
def inject_globals():
    pending_count = 0
    if g.get("user"):
        pending_count = get_db().execute(
            """
            SELECT COUNT(*) FROM material_requests
            WHERE status IN ('Pending Store Review', 'Pending Manager Approval', 'Approved - Ready to Issue')
            """
        ).fetchone()[0]
    return {
        "current_user": g.get("user"),
        "settings": g.get("settings"),
        "csrf_token": get_csrf_token(),
        "can_access": can_access,
        "pending_count": pending_count,
        "roles": ROLES,
        "equipment_statuses": EQUIPMENT_STATUSES,
        "priorities": PRIORITIES,
        "today": today_text(),
    }


def login_required(module_name=None):
    def decorator(view_func):
        @wraps(view_func)
        def wrapped(*args, **kwargs):
            if not g.get("user"):
                return redirect(url_for("login"))
            if module_name and not can_access(module_name):
                flash("You do not have permission to open that section.", "error")
                return redirect(url_for("overview"))
            return view_func(*args, **kwargs)

        return wrapped

    return decorator


# ------------------------------------------------------------------------------
# Authentication Routes
# ------------------------------------------------------------------------------
@app.route("/login", methods=["GET", "POST"])
def login():
    if g.get("user"):
        return redirect(url_for("overview"))

    if request.method == "POST":
        if not verify_csrf():
            return redirect(url_for("login"))
        identifier = request.form.get("identifier", "").strip()
        password = request.form.get("password", "")
        db = get_db()
        user = db.execute(
            """
            SELECT * FROM users
            WHERE (LOWER(username) = LOWER(?) OR LOWER(employee_id) = LOWER(?))
              AND is_active = 1
            """,
            (identifier, identifier),
        ).fetchone()

        if user and check_password_hash(user["password_hash"], password):
            session.clear()
            session["user_id"] = user["id"]
            session["csrf_token"] = secrets.token_hex(16)
            g.user = user
            add_audit("Auth", "Sign In", user["employee_id"], f"{user['name']} signed in")
            return redirect(url_for("overview"))

        flash("Invalid Employee ID/Username or password.", "error")

    return render_template("login.html")


@app.route("/logout", methods=["POST"])
def logout():
    if g.get("user") and verify_csrf():
        add_audit("Auth", "Log Out", g.user["employee_id"], f"{g.user['name']} logged out")
    session.clear()
    return redirect(url_for("login"))


# ------------------------------------------------------------------------------
# 1. Department Overview
# ------------------------------------------------------------------------------
@app.route("/")
@login_required("overview")
def overview():
    db = get_db()
    equipments = db.execute("SELECT * FROM equipment ORDER BY id DESC LIMIT 8").fetchall()
    total_equipment = db.execute("SELECT COUNT(*) FROM equipment").fetchone()[0]
    operational_count = db.execute(
        "SELECT COUNT(*) FROM equipment WHERE status = 'Operational'"
    ).fetchone()[0]
    inventory_count = db.execute("SELECT COUNT(*) FROM inventory").fetchone()[0]
    low_stock_count = db.execute(
        "SELECT COUNT(*) FROM inventory WHERE current_stock <= minimum_stock"
    ).fetchone()[0]
    pending_requests = db.execute(
        """
        SELECT * FROM material_requests
        WHERE status IN ('Pending Store Review', 'Pending Manager Approval', 'Approved - Ready to Issue')
        ORDER BY id DESC LIMIT 5
        """
    ).fetchall()
    pending_total = db.execute(
        """
        SELECT COUNT(*) FROM material_requests
        WHERE status IN ('Pending Store Review', 'Pending Manager Approval', 'Approved - Ready to Issue')
        """
    ).fetchone()[0]
    critical_pending = db.execute(
        """
        SELECT COUNT(*) FROM material_requests
        WHERE priority = 'Critical'
          AND status IN ('Pending Store Review', 'Pending Manager Approval', 'Approved - Ready to Issue')
        """
    ).fetchone()[0]

    return render_template(
        "overview.html",
        active_page="overview",
        page_title="Department Overview",
        equipments=equipments,
        total_equipment=total_equipment,
        operational_count=operational_count,
        inventory_count=inventory_count,
        low_stock_count=low_stock_count,
        pending_requests=pending_requests,
        pending_total=pending_total,
        critical_pending=critical_pending,
    )


# ------------------------------------------------------------------------------
# 2. Plant Master
# ------------------------------------------------------------------------------
@app.route("/plant-master")
@login_required("plant_master")
def plant_master():
    db = get_db()
    search = request.args.get("search", "").strip()
    if search:
        pattern = f"%{search}%"
        items = db.execute(
            """
            SELECT * FROM equipment
            WHERE machine_code LIKE ? OR name LIKE ? OR shed LIKE ? OR line LIKE ? OR category LIKE ?
            ORDER BY id DESC
            """,
            (pattern, pattern, pattern, pattern, pattern),
        ).fetchall()
    else:
        items = db.execute("SELECT * FROM equipment ORDER BY id DESC").fetchall()

    return render_template(
        "plant_master.html",
        active_page="plant_master",
        page_title="Plant Master",
        items=items,
        search=search,
    )


@app.route("/plant-master/add", methods=["POST"])
@login_required("plant_master")
def add_equipment():
    if not verify_csrf():
        return redirect(url_for("plant_master"))
    code = request.form.get("machine_code", "").strip()
    name = request.form.get("name", "").strip()
    shed = request.form.get("shed", "").strip()
    line = request.form.get("line", "").strip()
    category = request.form.get("category", "").strip()
    status = request.form.get("status", "Operational")

    if not code or not name or not shed or not line or status not in EQUIPMENT_STATUSES:
        flash("Please fill in Machine Code, Name, Shed, Line, and a valid Status.", "error")
        return redirect(url_for("plant_master"))

    try:
        db = get_db()
        db.execute(
            """
            INSERT INTO equipment (machine_code, name, shed, line, category, status)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (code, name, shed, line, category, status),
        )
        db.commit()
        add_audit("Plant Master", "Added Machine", code, f"{name} ({shed} / {line})")
        flash(f"Added machine {code}.", "success")
    except sqlite3.IntegrityError:
        flash(f"Machine code {code} already exists.", "error")

    return redirect(url_for("plant_master"))


@app.route("/plant-master/<int:eq_id>/update", methods=["POST"])
@login_required("plant_master")
def update_equipment(eq_id):
    if not verify_csrf():
        return redirect(url_for("plant_master"))
    status = request.form.get("status", "Operational")
    if status not in EQUIPMENT_STATUSES:
        flash("Invalid status selected.", "error")
        return redirect(url_for("plant_master"))

    db = get_db()
    row = db.execute("SELECT machine_code FROM equipment WHERE id = ?", (eq_id,)).fetchone()
    if row:
        db.execute(
            """
            UPDATE equipment
            SET status = ?
            WHERE id = ?
            """,
            (status, eq_id),
        )
        db.commit()
        add_audit("Plant Master", "Updated Status", row["machine_code"], f"Status set to {status}")
        flash(f"Updated {row['machine_code']}.", "success")
    return redirect(url_for("plant_master"))


@app.route("/plant-master/<int:eq_id>/delete", methods=["POST"])
@login_required("plant_master")
def delete_equipment(eq_id):
    if not verify_csrf():
        return redirect(url_for("plant_master"))
    db = get_db()
    row = db.execute("SELECT machine_code, name FROM equipment WHERE id = ?", (eq_id,)).fetchone()
    if row:
        db.execute("DELETE FROM equipment WHERE id = ?", (eq_id,))
        db.commit()
        add_audit("Plant Master", "Deleted Machine", row["machine_code"], f"Removed {row['name']}")
        flash(f"Deleted machine {row['machine_code']}.", "success")
    return redirect(url_for("plant_master"))


# ------------------------------------------------------------------------------
# 3. Material Requests
# ------------------------------------------------------------------------------
@app.route("/requests")
@login_required("requests")
def requests_page():
    db = get_db()
    rows = db.execute("SELECT * FROM material_requests ORDER BY id DESC").fetchall()
    inventory_items = db.execute(
        "SELECT id, part_code, name, category, rack_location, unit, current_stock, image_filename FROM inventory ORDER BY name"
    ).fetchall()
    inventory_map = {item["part_code"].strip().lower(): dict(item) for item in inventory_items}
    return render_template(
        "requests.html",
        active_page="requests",
        page_title="Material Requests",
        rows=rows,
        inventory_items=inventory_items,
        inventory_map=inventory_map,
    )


@app.route("/requests/add", methods=["POST"])
@login_required("requests")
def add_request():
    if not verify_csrf():
        return redirect(url_for("requests_page"))

    material_name = request.form.get("material_name", "").strip()
    part_code = request.form.get("part_code", "").strip()
    priority = request.form.get("priority", "Normal")
    shed = request.form.get("shed", "").strip()
    production_line = request.form.get("production_line", "").strip()
    reason = request.form.get("reason", "").strip()
    try:
        qty = int(request.form.get("requested_qty", "0"))
    except ValueError:
        qty = 0

    if not material_name or qty <= 0 or not shed or not production_line or priority not in PRIORITIES:
        flash("Please provide material name, positive quantity, shed, line, and priority.", "error")
        return redirect(url_for("requests_page"))

    db = get_db()
    next_num = (db.execute("SELECT COALESCE(MAX(id), 0) FROM material_requests").fetchone()[0]) + 1001
    req_code = f"REQ-{next_num}"
    db.execute(
        """
        INSERT INTO material_requests
        (req_code, material_name, part_code, requested_qty, priority, shed, production_line, reason, requester_name, requester_id, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Store Review', ?)
        """,
        (
            req_code,
            material_name,
            part_code,
            qty,
            priority,
            shed,
            production_line,
            reason,
            g.user["name"],
            g.user["id"],
            now_text(),
        ),
    )
    db.commit()
    add_audit("Requests", "Created Request", req_code, f"{material_name} x{qty} ({priority})")
    flash(f"Material request {req_code} submitted.", "success")
    return redirect(url_for("requests_page"))


@app.route("/requests/<int:req_id>/action", methods=["POST"])
@login_required("requests")
def request_action(req_id):
    if not verify_csrf():
        return redirect(url_for("requests_page"))
    action = request.form.get("action", "")
    role = g.user["role"]
    db = get_db()
    req_row = db.execute("SELECT * FROM material_requests WHERE id = ?", (req_id,)).fetchone()
    if not req_row:
        flash("Request not found.", "error")
        return redirect(url_for("requests_page"))

    if action == "approve" and role in {"Super Admin", "Store Keeper", "Equipment Incharge", "Engineer"}:
        new_status = "Approved - Ready to Issue"
    elif action == "reject" and role in {"Super Admin", "Store Keeper", "Equipment Incharge", "Engineer"}:
        new_status = "Rejected"
    elif action == "issue" and role in {"Super Admin", "Store Keeper", "Equipment Incharge", "Engineer"}:
        new_status = "Issued"
        # Deduct stock automatically if matching part_code exists in inventory
        if req_row["part_code"]:
            item = db.execute(
                "SELECT * FROM inventory WHERE part_code = ?", (req_row["part_code"],)
            ).fetchone()
            if item:
                new_stock = max(0, item["current_stock"] - req_row["requested_qty"])
                db.execute(
                    "UPDATE inventory SET current_stock = ? WHERE id = ?",
                    (new_stock, item["id"]),
                )
                db.execute(
                    """
                    INSERT INTO stock_transactions (inventory_id, part_code, material_name, tx_type, qty, remarks, actor_name, created_at)
                    VALUES (?, ?, ?, 'OUT', ?, ?, ?, ?)
                    """,
                    (
                        item["id"],
                        item["part_code"],
                        item["name"],
                        req_row["requested_qty"],
                        f"Issued for {req_row['req_code']}",
                        g.user["name"],
                        now_text(),
                    ),
                )
    else:
        flash("You are not authorized to perform this action.", "error")
        return redirect(url_for("requests_page"))

    db.execute("UPDATE material_requests SET status = ? WHERE id = ?", (new_status, req_id))
    db.commit()
    add_audit("Requests", f"Request {new_status}", req_row["req_code"], f"{req_row['material_name']} x{req_row['requested_qty']}")
    flash(f"Request {req_row['req_code']} marked as {new_status}.", "success")
    return redirect(url_for("requests_page"))


# ------------------------------------------------------------------------------
# 4. Store & Inventory (Dashboard + Stock Master + Transactions)
# ------------------------------------------------------------------------------
@app.route("/inventory")
@login_required("inventory")
def inventory_page():
    db = get_db()
    items = db.execute("SELECT * FROM inventory ORDER BY part_code").fetchall()
    transactions = db.execute(
        "SELECT * FROM stock_transactions ORDER BY id DESC LIMIT 20"
    ).fetchall()

    # Dashboard metrics
    consumed = db.execute(
        """
        SELECT part_code, material_name, SUM(qty) AS total_out
        FROM stock_transactions
        WHERE tx_type = 'OUT'
        GROUP BY part_code, material_name
        ORDER BY total_out DESC
        """
    ).fetchall()
    most_consumed = consumed[:5]
    low_consumed = list(reversed(consumed))[:5]
    low_stock = [i for i in items if i["current_stock"] <= i["minimum_stock"]]
    most_required = sorted(
        low_stock,
        key=lambda i: (i["minimum_stock"] - i["current_stock"]),
        reverse=True,
    )[:5]

    return render_template(
        "inventory.html",
        active_page="inventory",
        page_title="Store & Inventory",
        items=items,
        transactions=transactions,
        most_consumed=most_consumed,
        low_consumed=low_consumed,
        low_stock=low_stock,
        most_required=most_required,
        categories=INVENTORY_CATEGORIES,
    )


@app.route("/inventory/add", methods=["POST"])
@login_required("inventory")
def add_inventory():
    if not verify_csrf():
        return redirect(url_for("inventory_page"))
    part_code = request.form.get("part_code", "").strip()
    name = request.form.get("name", "").strip()
    category = request.form.get("category", "").strip()
    rack_location = request.form.get("rack_location", "").strip()
    unit = request.form.get("unit", "Nos").strip() or "Nos"
    try:
        current_stock = max(0, int(request.form.get("current_stock", "0")))
        minimum_stock = max(0, int(request.form.get("minimum_stock", "5")))
    except ValueError:
        flash("Stock values must be whole numbers.", "error")
        return redirect(url_for("inventory_page"))

    if not part_code or not name:
        flash("Part code and material name are required.", "error")
        return redirect(url_for("inventory_page"))

    image_file = request.files.get("image")
    image_filename = save_uploaded_image(image_file)
    if image_filename is None:
        flash("Please upload a valid image file (PNG, JPG, JPEG, WebP, or GIF).", "error")
        return redirect(url_for("inventory_page"))

    try:
        db = get_db()
        db.execute(
            """
            INSERT INTO inventory (part_code, name, category, rack_location, unit, current_stock, minimum_stock, image_filename)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (part_code, name, category, rack_location, unit, current_stock, minimum_stock, image_filename),
        )
        db.commit()
        add_audit("Inventory", "Added Item", part_code, f"{name} (Opening qty: {current_stock})")
        flash(f"Added inventory item {part_code}.", "success")
    except sqlite3.IntegrityError:
        remove_uploaded_image(image_filename)
        flash(f"Part code {part_code} already exists.", "error")

    return redirect(url_for("inventory_page"))


@app.route("/inventory/<int:item_id>/image", methods=["POST"])
@login_required("inventory")
def update_inventory_image(item_id):
    if not verify_csrf():
        return redirect(url_for("inventory_page"))
    db = get_db()
    row = db.execute(
        "SELECT part_code, name, image_filename FROM inventory WHERE id = ?", (item_id,)
    ).fetchone()
    if not row:
        flash("Material not found.", "error")
        return redirect(url_for("inventory_page"))

    if request.form.get("action") == "remove":
        remove_uploaded_image(row["image_filename"])
        db.execute("UPDATE inventory SET image_filename = '' WHERE id = ?", (item_id,))
        db.commit()
        add_audit("Inventory", "Removed Image", row["part_code"], f"Removed image for {row['name']}")
        flash(f"Removed image for {row['part_code']}.", "success")
        return redirect(url_for("inventory_page"))

    image_file = request.files.get("image")
    new_filename = save_uploaded_image(image_file)
    if new_filename is None or new_filename == "":
        flash("Please choose a valid image file (PNG, JPG, JPEG, WebP, or GIF).", "error")
        return redirect(url_for("inventory_page"))

    remove_uploaded_image(row["image_filename"])
    db.execute("UPDATE inventory SET image_filename = ? WHERE id = ?", (new_filename, item_id))
    db.commit()
    add_audit("Inventory", "Updated Image", row["part_code"], f"Updated image for {row['name']}")
    flash(f"Updated image for {row['part_code']}.", "success")
    return redirect(url_for("inventory_page"))


@app.route("/inventory/<int:item_id>/delete", methods=["POST"])
@login_required("inventory")
def delete_inventory(item_id):
    if not verify_csrf():
        return redirect(url_for("inventory_page"))
    db = get_db()
    row = db.execute("SELECT part_code, name, image_filename FROM inventory WHERE id = ?", (item_id,)).fetchone()
    if row:
        remove_uploaded_image(row["image_filename"])
        db.execute("DELETE FROM inventory WHERE id = ?", (item_id,))
        db.commit()
        add_audit("Inventory", "Deleted Item", row["part_code"], f"Deleted {row['name']} from Stock Master")
        flash(f"Deleted {row['part_code']} from Stock Master.", "success")
    return redirect(url_for("inventory_page"))


@app.route("/inventory/transaction", methods=["POST"])
@login_required("inventory")
def add_stock_transaction():
    if not verify_csrf():
        return redirect(url_for("inventory_page"))
    tx_type = request.form.get("tx_type", "IN")
    remarks = request.form.get("remarks", "").strip()
    try:
        item_id = int(request.form.get("inventory_id", "0"))
        qty = int(request.form.get("qty", "0"))
    except ValueError:
        flash("Please choose an item and enter a valid quantity.", "error")
        return redirect(url_for("inventory_page"))

    if tx_type not in {"IN", "OUT"} or qty <= 0:
        flash("Transaction type must be IN or OUT and quantity must be positive.", "error")
        return redirect(url_for("inventory_page"))

    db = get_db()
    item = db.execute("SELECT * FROM inventory WHERE id = ?", (item_id,)).fetchone()
    if not item:
        flash("Inventory item not found.", "error")
        return redirect(url_for("inventory_page"))

    if tx_type == "OUT" and qty > item["current_stock"]:
        flash(f"Not enough stock for {item['part_code']}. Available: {item['current_stock']}.", "error")
        return redirect(url_for("inventory_page"))

    new_stock = item["current_stock"] + qty if tx_type == "IN" else item["current_stock"] - qty
    db.execute("UPDATE inventory SET current_stock = ? WHERE id = ?", (new_stock, item_id))
    db.execute(
        """
        INSERT INTO stock_transactions (inventory_id, part_code, material_name, tx_type, qty, remarks, actor_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (item["id"], item["part_code"], item["name"], tx_type, qty, remarks, g.user["name"], now_text()),
    )
    db.commit()
    add_audit("Inventory", f"Stock {tx_type}", item["part_code"], f"{item['name']} qty {qty}. New stock: {new_stock}")
    flash(f"Stock {tx_type} recorded for {item['part_code']}. New balance: {new_stock}.", "success")
    return redirect(url_for("inventory_page"))


# ------------------------------------------------------------------------------
# 5. Users & Permissions
# ------------------------------------------------------------------------------
@app.route("/users")
@login_required("users")
def users_page():
    rows = get_db().execute("SELECT * FROM users ORDER BY id").fetchall()
    return render_template(
        "users.html",
        active_page="users",
        page_title="Users & Permissions",
        rows=rows,
    )


@app.route("/users/add", methods=["POST"])
@login_required("users")
def add_user():
    if not verify_csrf():
        return redirect(url_for("users_page"))
    username = request.form.get("username", "").strip()
    employee_id = request.form.get("employee_id", "").strip()
    name = request.form.get("name", "").strip()
    role = request.form.get("role", "Line Engineer")
    department = request.form.get("department", "").strip()
    password = request.form.get("password", "")

    if not username or not employee_id or not name or not password or role not in ROLES:
        flash("Please complete all required user fields.", "error")
        return redirect(url_for("users_page"))

    try:
        db = get_db()
        db.execute(
            """
            INSERT INTO users (username, employee_id, name, role, department, password_hash, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (username, employee_id, name, role, department, generate_password_hash(password), now_text()),
        )
        db.commit()
        add_audit("User Management", "Created User", employee_id, f"{name} ({role})")
        flash(f"User {name} created.", "success")
    except sqlite3.IntegrityError:
        flash("Username or Employee ID already exists.", "error")

    return redirect(url_for("users_page"))


@app.route("/users/<int:user_id>/toggle", methods=["POST"])
@login_required("users")
def toggle_user(user_id):
    if not verify_csrf():
        return redirect(url_for("users_page"))
    if user_id == g.user["id"]:
        flash("You cannot deactivate your own active account.", "error")
        return redirect(url_for("users_page"))

    db = get_db()
    row = db.execute("SELECT employee_id, name, is_active FROM users WHERE id = ?", (user_id,)).fetchone()
    if row:
        new_active = 0 if row["is_active"] else 1
        db.execute("UPDATE users SET is_active = ? WHERE id = ?", (new_active, user_id))
        db.commit()
        state = "Activated" if new_active else "Deactivated"
        add_audit("User Management", f"{state} User", row["employee_id"], row["name"])
        flash(f"{state} {row['name']}.", "success")
    return redirect(url_for("users_page"))


@app.route("/users/<int:user_id>/delete", methods=["POST"])
@login_required("users")
def delete_user(user_id):
    if not verify_csrf():
        return redirect(url_for("users_page"))
    if user_id == g.user["id"]:
        flash("You cannot delete your own active account.", "error")
        return redirect(url_for("users_page"))
    db = get_db()
    row = db.execute("SELECT employee_id, name FROM users WHERE id = ?", (user_id,)).fetchone()
    if row:
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
        db.commit()
        add_audit("User Management", "Deleted User", row["employee_id"], row["name"])
        flash(f"Deleted user {row['name']}.", "success")
    return redirect(url_for("users_page"))


# ------------------------------------------------------------------------------
# 6. Audit Trail
# ------------------------------------------------------------------------------
@app.route("/audit-log")
@login_required("audit_log")
def audit_log_page():
    db = get_db()
    search = request.args.get("search", "").strip()
    module_filter = request.args.get("module", "All").strip()

    query = "SELECT * FROM audit_log WHERE 1=1"
    params = []
    if module_filter and module_filter != "All":
        query += " AND module = ?"
        params.append(module_filter)
    if search:
        pattern = f"%{search}%"
        query += " AND (actor_name LIKE ? OR action LIKE ? OR entity_id LIKE ? OR details LIKE ?)"
        params.extend([pattern, pattern, pattern, pattern])
    query += " ORDER BY id DESC LIMIT 200"

    logs = db.execute(query, params).fetchall()
    modules = ["Auth", "Plant Master", "Requests", "Inventory", "User Management", "System Config"]
    return render_template(
        "audit_log.html",
        active_page="audit_log",
        page_title="Audit Trail",
        logs=logs,
        modules=modules,
        search=search,
        module_filter=module_filter,
    )


@app.route("/audit-log/export")
@login_required("audit_log")
def export_audit_csv():
    logs = get_db().execute("SELECT * FROM audit_log ORDER BY id DESC").fetchall()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Time", "Actor", "Role", "Module", "Action", "Entity ID", "Details"])
    for log in logs:
        writer.writerow([
            log["id"],
            log["created_at"],
            log["actor_name"],
            log["actor_role"],
            log["module"],
            log["action"],
            log["entity_id"],
            log["details"],
        ])
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=audit_trail.csv"},
    )


# ------------------------------------------------------------------------------
# 7. Website Administration
# ------------------------------------------------------------------------------
@app.route("/admin-settings", methods=["GET", "POST"])
@login_required("admin_settings")
def admin_settings():
    db = get_db()
    if request.method == "POST":
        if not verify_csrf():
            return redirect(url_for("admin_settings"))
        site_title = request.form.get("site_title", "").strip()
        department_name = request.form.get("department_name", "").strip()
        footer_text = request.form.get("footer_text", "").strip()
        if not site_title or not department_name:
            flash("Site title and department name are required.", "error")
            return redirect(url_for("admin_settings"))
        db.execute(
            "UPDATE settings SET site_title = ?, department_name = ?, footer_text = ? WHERE id = 1",
            (site_title, department_name, footer_text),
        )
        db.commit()
        add_audit("System Config", "Updated Settings", "SITE", f"Title: {site_title}")
        flash("Website settings saved.", "success")
        return redirect(url_for("admin_settings"))

    return render_template(
        "admin_settings.html",
        active_page="admin_settings",
        page_title="Website Administration",
    )


@app.route("/admin-settings/backup")
@login_required("admin_settings")
def download_backup():
    db = get_db()
    backup = {
        "exported_at": now_text(),
        "settings": dict(db.execute("SELECT * FROM settings WHERE id = 1").fetchone()),
        "equipment": [dict(r) for r in db.execute("SELECT * FROM equipment").fetchall()],
        "inventory": [dict(r) for r in db.execute("SELECT * FROM inventory").fetchall()],
        "stock_transactions": [dict(r) for r in db.execute("SELECT * FROM stock_transactions").fetchall()],
        "material_requests": [dict(r) for r in db.execute("SELECT * FROM material_requests").fetchall()],
        "users": [
            {k: v for k, v in dict(r).items() if k != "password_hash"}
            for r in db.execute("SELECT * FROM users").fetchall()
        ],
        "audit_log": [dict(r) for r in db.execute("SELECT * FROM audit_log").fetchall()],
    }
    return Response(
        json.dumps(backup, indent=2),
        mimetype="application/json",
        headers={"Content-Disposition": "attachment; filename=dixon_backup.json"},
    )


# ------------------------------------------------------------------------------
# Start Application
# ------------------------------------------------------------------------------
init_db()

if __name__ == "__main__":
    # Runs on all LAN interfaces at port 5000 (http://localhost:5000)
    app.run(host="0.0.0.0", port=5000, debug=False)
