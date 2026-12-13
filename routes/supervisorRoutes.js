const express = require('express');
const { pool } = require('../config/db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('Supervisor'));

// Supervisor Dashboard - List Assigned Projects
router.get('/dashboard', async (req, res, next) => {
  try {
    const supEmail = req.session.user.email;

    const [projects] = await pool.query(
      `SELECT p.*, o.OptionName, d.DepartmentName,
              s.StudentFirstName, s.StudentLastName, s.StudentEmail, s.StudentPhoneNumber
       FROM Project p
       LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
       LEFT JOIN Department d ON d.OptionCode = o.OptionCode
       LEFT JOIN Student s ON p.StudentRegNumber = s.StudentRegNumber
       WHERE p.SupervisorEmail = ?
       ORDER BY FIELD(p.ProjectStatus, 'Approved', 'Completed', 'Pending', 'Rejected'), p.UpdatedAt DESC`,
      [supEmail]
    );

    res.render('supervisor/dashboard', {
      title: 'Supervisor Dashboard | RP FYP Portal',
      projects,
    });
  } catch (err) {
    next(err);
  }
});

// View Assigned Project & Interact with Student
router.get('/projects/:code', async (req, res, next) => {
  try {
    const supEmail = req.session.user.email;
    const projectCode = req.params.code;

    const [rows] = await pool.query(
      `SELECT p.*, o.OptionName, d.DepartmentName,
              s.StudentFirstName, s.StudentLastName, s.StudentEmail, s.StudentPhoneNumber
       FROM Project p
       LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
       LEFT JOIN Department d ON d.OptionCode = o.OptionCode
       LEFT JOIN Student s ON p.StudentRegNumber = s.StudentRegNumber
       WHERE p.ProjectCode = ? AND p.SupervisorEmail = ?`,
      [projectCode, supEmail]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Assigned project not found.' };
      return res.redirect('/supervisor/dashboard');
    }

    const [interactions] = await pool.query(
      'SELECT * FROM ProjectInteraction WHERE ProjectCode = ? ORDER BY CreatedAt ASC',
      [projectCode]
    );

    res.render('supervisor/project-detail', {
      title: `${rows[0].ProjectName} | Supervisor Review`,
      project: rows[0],
      interactions,
    });
  } catch (err) {
    next(err);
  }
});

// Supervisor Sends Feedback / Interacts with Student
router.post('/projects/:code/interact', async (req, res, next) => {
  try {
    const supEmail = req.session.user.email;
    const projectCode = req.params.code;
    const message = (req.body.Message || '').trim();

    if (!message) {
      req.session.flash = { type: 'warning', message: 'Please enter a message.' };
      return res.redirect(`/supervisor/projects/${projectCode}`);
    }

    const [rows] = await pool.query(
      'SELECT ProjectCode FROM Project WHERE ProjectCode = ? AND SupervisorEmail = ?',
      [projectCode, supEmail]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Assigned project not found.' };
      return res.redirect('/supervisor/dashboard');
    }

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message)
       VALUES (?, 'Supervisor', ?, ?, ?)`,
      [projectCode, supEmail, req.session.user.name, message]
    );

    req.session.flash = { type: 'success', message: 'Feedback sent to the student.' };
    res.redirect(`/supervisor/projects/${projectCode}`);
  } catch (err) {
    next(err);
  }
});

// Supervisor Marks Project as Completed (upon verifying dissertation & source codes)
router.post('/projects/:code/complete', async (req, res, next) => {
  try {
    const supEmail = req.session.user.email;
    const projectCode = req.params.code;

    const [rows] = await pool.query(
      'SELECT ProjectCode, ProjectDissertation, ProjectSourceCodes FROM Project WHERE ProjectCode = ? AND SupervisorEmail = ?',
      [projectCode, supEmail]
    );

    if (rows.length === 0) {
      req.session.flash = { type: 'danger', message: 'Assigned project not found.' };
      return res.redirect('/supervisor/dashboard');
    }

    await pool.query(
      "UPDATE Project SET ProjectStatus = 'Completed' WHERE ProjectCode = ? AND SupervisorEmail = ?",
      [projectCode, supEmail]
    );

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message)
       VALUES (?, 'Supervisor', ?, ?, 'Project verified and marked as Completed.')`,
      [projectCode, supEmail, req.session.user.name]
    );

    req.session.flash = {
      type: 'success',
      message: `Project ${projectCode} marked as Completed!`,
    };
    res.redirect(`/supervisor/projects/${projectCode}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
