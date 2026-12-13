const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const { dbConfig, pool } = require('./db');

/**
 * Automatically creates the FYP database, tables, and starter RP Musanze data
 * if MySQL is running and the tables are empty.
 */
async function initDatabase() {
  const adminConn = await mysql.createConnection({
    host: dbConfig.host,
    user: dbConfig.user,
    password: dbConfig.password,
    port: dbConfig.port,
  });

  try {
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await adminConn.query(`USE \`${dbConfig.database}\``);

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS Student (
        StudentRegNumber VARCHAR(30) PRIMARY KEY,
        StudentFirstName VARCHAR(80) NOT NULL,
        StudentLastName VARCHAR(80) NOT NULL,
        StudentGender ENUM('Male', 'Female', 'Other') NOT NULL,
        StudentEmail VARCHAR(120) NOT NULL UNIQUE,
        StudentPhoneNumber VARCHAR(25) NOT NULL UNIQUE,
        StudentPassword VARCHAR(255) NOT NULL,
        OptionCode VARCHAR(30) NULL,
        CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS \`Option\` (
        OptionCode VARCHAR(30) PRIMARY KEY,
        OptionName VARCHAR(120) NOT NULL,
        StudentRegNumber VARCHAR(30) NULL,
        CONSTRAINT fk_option_student
          FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
          ON DELETE SET NULL ON UPDATE CASCADE
      )
    `);

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS Department (
        DepartmentCode VARCHAR(30) PRIMARY KEY,
        DepartmentName VARCHAR(120) NOT NULL,
        OptionCode VARCHAR(30) NOT NULL,
        CONSTRAINT fk_department_option
          FOREIGN KEY (OptionCode) REFERENCES \`Option\`(OptionCode)
          ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS Supervisor (
        SupervisorEmail VARCHAR(120) PRIMARY KEY,
        SupervisorFirstName VARCHAR(80) NOT NULL,
        SupervisorLastName VARCHAR(80) NOT NULL,
        SupervisorPhoneNumber VARCHAR(25) NOT NULL,
        SupervisorPassword VARCHAR(255) NOT NULL,
        ProjectCode VARCHAR(30) NULL
      )
    `);

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS Project (
        ProjectCode VARCHAR(30) PRIMARY KEY,
        ProjectName VARCHAR(200) NOT NULL,
        ProjectProblems TEXT NOT NULL,
        ProjectSolutions TEXT NOT NULL,
        ProjectAbstract TEXT NOT NULL,
        ProjectDissertation VARCHAR(255) NULL,
        ProjectSourceCodes VARCHAR(255) NULL,
        OptionCode VARCHAR(30) NOT NULL,
        StudentRegNumber VARCHAR(30) NULL,
        SupervisorEmail VARCHAR(120) NULL,
        ProjectStatus ENUM('Pending', 'Approved', 'Rejected', 'Completed') NOT NULL DEFAULT 'Pending',
        MarketPromoted TINYINT(1) NOT NULL DEFAULT 0,
        CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UpdatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_project_option
          FOREIGN KEY (OptionCode) REFERENCES \`Option\`(OptionCode)
          ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_project_student
          FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
          ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT fk_project_supervisor
          FOREIGN KEY (SupervisorEmail) REFERENCES Supervisor(SupervisorEmail)
          ON DELETE SET NULL ON UPDATE CASCADE
      )
    `);

    // Add foreign key from Supervisor.ProjectCode -> Project.ProjectCode if missing
    const [fkRows] = await adminConn.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Supervisor' AND CONSTRAINT_NAME = 'fk_supervisor_project'`,
      [dbConfig.database]
    );
    if (fkRows.length === 0) {
      await adminConn.query(`
        ALTER TABLE Supervisor
        ADD CONSTRAINT fk_supervisor_project
        FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
        ON DELETE SET NULL ON UPDATE CASCADE
      `);
    }

    await adminConn.query(`
      CREATE TABLE IF NOT EXISTS ProjectInteraction (
        InteractionId INT AUTO_INCREMENT PRIMARY KEY,
        ProjectCode VARCHAR(30) NOT NULL,
        SenderRole ENUM('Student', 'Supervisor', 'Program') NOT NULL,
        SenderId VARCHAR(120) NOT NULL,
        SenderName VARCHAR(120) NOT NULL,
        Message TEXT NOT NULL,
        CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_interaction_project
          FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
          ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);

    await seedInitialData();
  } finally {
    await adminConn.end();
  }
}

const DEPARTMENTS_AND_OPTIONS = [
  ['OPT-IT', 'IT', 'DEPT-ICT-IT', 'ICT'],
  ['OPT-ECO', 'ECO', 'DEPT-ICT-ECO', 'ICT'],
  ['OPT-CA', 'Culinary Arts', 'DEPT-HM-CA', 'Hospitality Management'],
  ['OPT-FBO', 'Food and Beverage Operations', 'DEPT-HM-FBO', 'Hospitality Management'],
  ['OPT-RDM', 'Room Division Management', 'DEPT-HM-RDM', 'Hospitality Management'],
  ['OPT-CP', 'Crop Production', 'DEPT-AE-CP', 'Agricultural Engineering'],
  ['OPT-IDT', 'Irrigation and Drainage Technology', 'DEPT-AE-IDT', 'Agricultural Engineering'],
  ['OPT-FP', 'Food Processing', 'DEPT-AE-FP', 'Agricultural Engineering'],
  ['OPT-CT', 'Construction Technology', 'DEPT-CE-CT', 'Civil Engineering'],
  ['OPT-HT', 'Highway Technology', 'DEPT-CE-HT', 'Civil Engineering'],
  ['OPT-WST', 'Water and Sanitation Technology', 'DEPT-CE-WST', 'Civil Engineering'],
  ['OPT-ELT', 'Electrical Technology', 'DEPT-EEE-ELT', 'Electrical and Electronics Engineering'],
  ['OPT-EAT', 'Electrical Automation Technology', 'DEPT-EEE-EAT', 'Electrical and Electronics Engineering'],
];

async function syncDepartmentsAndOptions() {
  // 1. Upsert all current options
  await pool.query(
    `INSERT INTO \`Option\` (OptionCode, OptionName, StudentRegNumber)
     VALUES ?
     ON DUPLICATE KEY UPDATE OptionName = VALUES(OptionName)`,
    [DEPARTMENTS_AND_OPTIONS.map(([optCode, optName]) => [optCode, optName, null])]
  );

  // 2. Migrate any existing Student/Project rows referencing legacy option codes
  const legacyOptionMap = {
    'OPT-ET': 'OPT-EAT',
    'OPT-RE': 'OPT-ELT',
    'OPT-CE': 'OPT-CT',
    'OPT-AG': 'OPT-IDT',
  };
  for (const [oldCode, newCode] of Object.entries(legacyOptionMap)) {
    await pool.query('UPDATE Student SET OptionCode = ? WHERE OptionCode = ?', [newCode, oldCode]);
    await pool.query('UPDATE Project SET OptionCode = ? WHERE OptionCode = ?', [newCode, oldCode]);
  }

  // 3. Remove legacy department and option rows
  await pool.query(
    `DELETE FROM Department
     WHERE DepartmentCode IN ('DEPT-ICT', 'DEPT-EEE', 'DEPT-ENE', 'DEPT-CIV', 'DEPT-AGR')
        OR OptionCode IN ('OPT-ET', 'OPT-RE', 'OPT-CE', 'OPT-AG')`
  );
  await pool.query(
    `DELETE FROM \`Option\`
     WHERE OptionCode IN ('OPT-ET', 'OPT-RE', 'OPT-CE', 'OPT-AG')`
  );

  // 4. Upsert all department-option mappings
  await pool.query(
    `INSERT INTO Department (DepartmentCode, DepartmentName, OptionCode)
     VALUES ?
     ON DUPLICATE KEY UPDATE DepartmentName = VALUES(DepartmentName), OptionCode = VALUES(OptionCode)`,
    [DEPARTMENTS_AND_OPTIONS.map(([optCode, , deptCode, deptName]) => [deptCode, deptName, optCode])]
  );
}

async function seedInitialData() {
  await syncDepartmentsAndOptions();

  const [supRows] = await pool.query('SELECT COUNT(*) AS count FROM Supervisor');
  if (supRows[0].count === 0) {
    const supPass = await bcrypt.hash('supervisor123', 10);
    await pool.query(
      `INSERT INTO Supervisor
       (SupervisorEmail, SupervisorFirstName, SupervisorLastName, SupervisorPhoneNumber, SupervisorPassword, ProjectCode)
       VALUES ?`,
      [[
        ['j.habimana@rpmusanze.ac.rw', 'Jean', 'Habimana', '+250788100201', supPass, null],
        ['a.mukamana@rpmusanze.ac.rw', 'Alice', 'Mukamana', '+250788100202', supPass, null],
        ['e.nsengiyumva@rpmusanze.ac.rw', 'Eric', 'Nsengiyumva', '+250788100203', supPass, null],
      ]]
    );
  }

  const [stuRows] = await pool.query('SELECT COUNT(*) AS count FROM Student');
  if (stuRows[0].count === 0) {
    const stuPass = await bcrypt.hash('student123', 10);
    await pool.query(
      `INSERT INTO Student
       (StudentRegNumber, StudentFirstName, StudentLastName, StudentGender, StudentEmail, StudentPhoneNumber, StudentPassword, OptionCode)
       VALUES ?`,
      [[
        ['22RP01001', 'Divine', 'Uwimana', 'Female', 'divine.uwimana@student.rp.ac.rw', '+250788200101', stuPass, 'OPT-IT'],
        ['22RP01002', 'Patrick', 'Niyonzima', 'Male', 'patrick.niyonzima@student.rp.ac.rw', '+250788200102', stuPass, 'OPT-EAT'],
        ['22RP01003', 'Claudine', 'Iradukunda', 'Female', 'claudine.iradukunda@student.rp.ac.rw', '+250788200103', stuPass, 'OPT-ELT'],
      ]]
    );

    // Link representative StudentRegNumber on Option rows as modeled in schema
    await pool.query("UPDATE `Option` SET StudentRegNumber = '22RP01001' WHERE OptionCode = 'OPT-IT'");
    await pool.query("UPDATE `Option` SET StudentRegNumber = '22RP01002' WHERE OptionCode = 'OPT-EAT'");
    await pool.query("UPDATE `Option` SET StudentRegNumber = '22RP01003' WHERE OptionCode = 'OPT-ELT'");
  }

  const [projRows] = await pool.query('SELECT COUNT(*) AS count FROM Project');
  if (projRows[0].count === 0) {
    await pool.query(
      `INSERT INTO Project
       (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectDissertation, ProjectSourceCodes, OptionCode, StudentRegNumber, SupervisorEmail, ProjectStatus, MarketPromoted)
       VALUES ?`,
      [[
        [
          'FYP-2025-001',
          'Smart Potato Disease Detection Mobile & Web System',
          'Farmers in Musanze District lose up to 40% of Irish potato yield due to late detection of blight diseases and limited access to agronomists.',
          'An AI-assisted image classification web and mobile portal that detects early and late blight from leaf photos and recommends localized treatments.',
          'This project builds an accessible crop diagnostics platform tailored for Northern Province potato cooperatives, integrating offline-friendly photo capture, agronomic guidance, and cooperative reporting.',
          'https://github.com/rp-musanze/fyp-potato-dissertation.pdf',
          'https://github.com/rp-musanze/smart-potato-disease-detector',
          'OPT-IT',
          '22RP01001',
          'j.habimana@rpmusanze.ac.rw',
          'Completed',
          1,
        ],
        [
          'FYP-2025-002',
          'IoT Automated Greenhouse Irrigation Controller',
          'Manual irrigation in Musanze greenhouses causes water waste and inconsistent soil moisture during dry seasons.',
          'An ESP32 soil-moisture and temperature sensor network that automates drip irrigation valves and sends SMS alerts to farmers.',
          'Designed and tested a low-cost solar-powered IoT controller for horticulture greenhouses, cutting water consumption by 35% while stabilizing crop growth.',
          'https://github.com/rp-musanze/iot-greenhouse-dissertation.pdf',
          'https://github.com/rp-musanze/iot-greenhouse-controller',
          'OPT-EAT',
          '22RP01002',
          'a.mukamana@rpmusanze.ac.rw',
          'Completed',
          1,
        ],
        [
          'FYP-2026-003',
          'Solar Micro-Grid Load Balancing Monitor for Rural Clinics',
          'Off-grid rural health posts experience battery deep-discharge and inverter shutdowns due to unmonitored medical equipment loads.',
          'A real-time energy monitoring dashboard with priority load shedding to protect vaccine refrigerators and critical clinic lighting.',
          'This system monitors battery state-of-charge and AC load circuits in rural solar installations, automatically prioritizing critical medical appliances.',
          null,
          null,
          'OPT-ELT',
          '22RP01003',
          'e.nsengiyumva@rpmusanze.ac.rw',
          'Approved',
          0,
        ],
      ]]
    );

    await pool.query("UPDATE Supervisor SET ProjectCode = 'FYP-2025-001' WHERE SupervisorEmail = 'j.habimana@rpmusanze.ac.rw'");
    await pool.query("UPDATE Supervisor SET ProjectCode = 'FYP-2025-002' WHERE SupervisorEmail = 'a.mukamana@rpmusanze.ac.rw'");
    await pool.query("UPDATE Supervisor SET ProjectCode = 'FYP-2026-003' WHERE SupervisorEmail = 'e.nsengiyumva@rpmusanze.ac.rw'");

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message) VALUES ?`,
      [[
        ['FYP-2025-001', 'Supervisor', 'j.habimana@rpmusanze.ac.rw', 'Jean Habimana', 'Great accuracy on the test dataset. Please attach the final signed dissertation PDF and repository link.'],
        ['FYP-2025-001', 'Student', '22RP01001', 'Divine Uwimana', 'Thank you sir! Both the dissertation book and source code repository have been uploaded for final verification.'],
        ['FYP-2025-001', 'Program', 'program@rpmusanze.ac.rw', 'Program Coordinator', 'Project verified, marked Completed, and promoted to the RP Musanze Innovation Market showcase.'],
      ]]
    );
  }
}

module.exports = { initDatabase };
