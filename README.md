# RP Musanze College — Final Year Project (FYP) Portal

A clean, user-friendly Node.js + Express + MySQL + Bootstrap 5 web application built according to the **RP/FYP PORTAL** specification.

> **Note:** Rename the folder `22RP00000` to your actual RP Musanze Student Registration Number if required by your submission instructions.

## Features
- **Student Registration & Login**: Students create an account and sign in using their **Registration Number (`StudentRegNumber`)** and **Password**.
- **Anti-Redundancy Project Search**: Students can search completed/existing projects by keyword and Program/Option, plus live similarity detection when typing a new proposal.
- **Proposal Submission & Pre-Approval Control**:
  - Submit proposals to a Program/Option with Problem Statement, Proposed Solution, Abstract, and optional Dissertation/Source Code attachments.
  - **View, Modify, and Delete** projects **only before Program approval** (`Pending` status).
- **Program Coordinator Review**:
  - Review submitted proposals with automatic redundancy warnings.
  - Approve proposals and assign a **Supervisor**, or reject duplicate proposals.
  - Promote completed innovative projects to the **Market-Ready Showcase**.
- **Supervisor & Completion Interaction**:
  - Supervisors review assigned projects, inspect uploaded Dissertation Books & Source Codes, communicate directly with students, and mark projects **Completed**.

## Database Schema (`FYP`)
See `database/fyp.sql` for the full MySQL schema:
- `Student`
- `Option`
- `Department`
- `Project`
- `Supervisor`
- `ProjectInteraction`

## How to Run (XAMPP + Node.js)
1. Open **XAMPP Control Panel** and start **MySQL**.
2. Open a terminal in this project folder and run:
   ```bash
   npm start
   ```
   On startup, `config/initDb.js` automatically creates the `FYP` database, all tables, and starter RP Musanze sample data (or you can import `database/fyp.sql` in phpMyAdmin).
3. Visit `http://localhost:3000` in your browser.

## Demo Accounts (Seeded Automatically)
- **Student**: `22RP01001` / `student123`
- **Supervisor**: `j.habimana@rpmusanze.ac.rw` / `supervisor123`
- **Program Coordinator**: `program@rpmusanze.ac.rw` / `program123`
