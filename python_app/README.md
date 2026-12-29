# Equipment Department Portal (Python + HTML + CSS)

This folder contains a clean, standalone version of the application written only in **Python (Flask + SQLite)**, **HTML**, and **CSS** (no JavaScript required).

## Files
- `app.py` — Backend routes, login, permissions, and SQLite database (`equipment_dept.db` is created automatically on first run).
- `static/style.css` — Plain CSS stylesheet using Times New Roman and the simple light office theme.
- `templates/` — Plain HTML pages for all 7 sections (Overview, PM & Plant Master, Material Requests, Store & Inventory, Users & Permissions, Audit Trail, Website Administration, and Sign In).
- `requirements.txt` — Python package list (`Flask` and `waitress`).

## How to Run Locally or on Your LAN
1. Open a terminal inside the `python_app` folder.
2. Install requirements:
   ```bash
   pip install -r requirements.txt
   ```
3. Run the server:
   ```bash
   python app.py
   ```
   Or for LAN / production use with Waitress:
   ```bash
   waitress-serve --host=0.0.0.0 --port=5000 app:app
   ```
4. Open `http://localhost:5000` (or `http://<your-pc-ip>:5000` from other computers on the same LAN).

## Default Starter Accounts
All starter accounts use the password from the `DEFAULT_USER_PASSWORD` environment variable, or `dixon123` if unset. Please change passwords after your first sign-in.
- `superadmin` (`EMP-001`) — Super Admin
- `pavan.engineer` (`EMP-102`) — Engineer
- `vikram.incharge` (`EMP-020`) — Equipment Incharge
- `store.keeper` (`EMP-055`) — Store Keeper

## Hosting with Windows IIS
1. Run Waitress as shown above on `127.0.0.1:5000`.
2. In IIS Manager, install **URL Rewrite** and **Application Request Routing (ARR)**.
3. Enable the proxy in ARR and add a Reverse Proxy rule forwarding your site requests to `http://127.0.0.1:5000`.
