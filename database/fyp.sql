-- ============================================================
-- RP Musanze College - Final Year Project (FYP) Portal
-- Database Name: FYP
-- ============================================================

CREATE DATABASE IF NOT EXISTS FYP CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE FYP;

-- 1. Student Table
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
);

-- 2. Option (Program) Table
CREATE TABLE IF NOT EXISTS `Option` (
    OptionCode VARCHAR(30) PRIMARY KEY,
    OptionName VARCHAR(120) NOT NULL,
    StudentRegNumber VARCHAR(30) NULL,
    CONSTRAINT fk_option_student
        FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
        ON DELETE SET NULL ON UPDATE CASCADE
);

-- 3. Department Table
CREATE TABLE IF NOT EXISTS Department (
    DepartmentCode VARCHAR(30) PRIMARY KEY,
    DepartmentName VARCHAR(120) NOT NULL,
    OptionCode VARCHAR(30) NOT NULL,
    CONSTRAINT fk_department_option
        FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- 4. Supervisor Table (created before FK circular link or altered after Project)
CREATE TABLE IF NOT EXISTS Supervisor (
    SupervisorEmail VARCHAR(120) PRIMARY KEY,
    SupervisorFirstName VARCHAR(80) NOT NULL,
    SupervisorLastName VARCHAR(80) NOT NULL,
    SupervisorPhoneNumber VARCHAR(25) NOT NULL,
    SupervisorPassword VARCHAR(255) NOT NULL,
    ProjectCode VARCHAR(30) NULL
);

-- 5. Project Table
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
        FOREIGN KEY (OptionCode) REFERENCES `Option`(OptionCode)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_project_student
        FOREIGN KEY (StudentRegNumber) REFERENCES Student(StudentRegNumber)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_project_supervisor
        FOREIGN KEY (SupervisorEmail) REFERENCES Supervisor(SupervisorEmail)
        ON DELETE SET NULL ON UPDATE CASCADE
);

-- Link Supervisor.ProjectCode -> Project.ProjectCode
ALTER TABLE Supervisor
    ADD CONSTRAINT fk_supervisor_project
    FOREIGN KEY (ProjectCode) REFERENCES Project(ProjectCode)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- 6. Project Interaction / Feedback Table (Student <-> Supervisor <-> Program)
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
);

-- Seed Departments & Options
INSERT INTO `Option` (OptionCode, OptionName, StudentRegNumber) VALUES
    ('OPT-IT', 'IT', NULL),
    ('OPT-ECO', 'ECO', NULL),
    ('OPT-CA', 'Culinary Arts', NULL),
    ('OPT-FBO', 'Food and Beverage Operations', NULL),
    ('OPT-RDM', 'Room Division Management', NULL),
    ('OPT-CP', 'Crop Production', NULL),
    ('OPT-IDT', 'Irrigation and Drainage Technology', NULL),
    ('OPT-FP', 'Food Processing', NULL),
    ('OPT-CT', 'Construction Technology', NULL),
    ('OPT-HT', 'Highway Technology', NULL),
    ('OPT-WST', 'Water and Sanitation Technology', NULL),
    ('OPT-ELT', 'Electrical Technology', NULL),
    ('OPT-EAT', 'Electrical Automation Technology', NULL)
ON DUPLICATE KEY UPDATE OptionName = VALUES(OptionName);

INSERT INTO Department (DepartmentCode, DepartmentName, OptionCode) VALUES
    ('DEPT-ICT-IT', 'ICT', 'OPT-IT'),
    ('DEPT-ICT-ECO', 'ICT', 'OPT-ECO'),
    ('DEPT-HM-CA', 'Hospitality Management', 'OPT-CA'),
    ('DEPT-HM-FBO', 'Hospitality Management', 'OPT-FBO'),
    ('DEPT-HM-RDM', 'Hospitality Management', 'OPT-RDM'),
    ('DEPT-AE-CP', 'Agricultural Engineering', 'OPT-CP'),
    ('DEPT-AE-IDT', 'Agricultural Engineering', 'OPT-IDT'),
    ('DEPT-AE-FP', 'Agricultural Engineering', 'OPT-FP'),
    ('DEPT-CE-CT', 'Civil Engineering', 'OPT-CT'),
    ('DEPT-CE-HT', 'Civil Engineering', 'OPT-HT'),
    ('DEPT-CE-WST', 'Civil Engineering', 'OPT-WST'),
    ('DEPT-EEE-ELT', 'Electrical and Electronics Engineering', 'OPT-ELT'),
    ('DEPT-EEE-EAT', 'Electrical and Electronics Engineering', 'OPT-EAT')
ON DUPLICATE KEY UPDATE DepartmentName = VALUES(DepartmentName), OptionCode = VALUES(OptionCode);
