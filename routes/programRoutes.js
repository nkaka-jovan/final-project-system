const express = require('express');
const { pool } = require('../config/db');
const { requireRole } = require('../middleware/auth');
const { findSimilarProjects } = require('../utils/similarity');

const router = express.Router();

router.use(requireRole('HOD', 'Program'));

// HOD System Management Dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const [projects] = await pool.query(`
      SELECT p.*, o.OptionName, d.DepartmentName,
             s.StudentFirstName, s.StudentLastName, s.StudentEmail, s.StudentPhoneNumber,
             sup.SupervisorFirstName, sup.SupervisorLastName
      FROM Project p
      LEFT JOIN \`Option\` o ON p.OptionCode = o.OptionCode
      LEFT JOIN Department d ON d.OptionCode = o.OptionCode
      LEFT JOIN Student s ON p.StudentRegNumber = s.StudentRegNumber
      LEFT JOIN Supervisor sup ON p.SupervisorEmail = sup.SupervisorEmail
      ORDER BY FIELD(p.ProjectStatus, 'Pending', 'Approved', 'Completed', 'Rejected'), p.CreatedAt DESC
    `);

    const [supervisors] = await pool.query(
      'SELECT SupervisorEmail, SupervisorFirstName, SupervisorLastName, SupervisorPhoneNumber FROM Supervisor ORDER BY SupervisorFirstName ASC'
    );

    // Attach redundancy/similarity matches for Pending proposals so Program verifies originality
    const enrichedProjects = projects.map((project) => {
      if (project.ProjectStatus === 'Pending') {
        const matches = findSimilarProjects(
          `${project.ProjectName} ${project.ProjectProblems} ${project.ProjectSolutions}`,
          projects,
          project.ProjectCode
        );
        return { ...project, similarMatches: matches };
      }
      return { ...project, similarMatches: [] };
    });

    res.render('program/dashboard', {
      title: 'HOD System Management | RP FYP Portal',
      projects: enrichedProjects,
      supervisors,
    });
  } catch (err) {
    next(err);
  }
});

// Approve Proposal & Assign Supervisor
router.post('/projects/:code/approve', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const supervisorEmail = (req.body.SupervisorEmail || '').trim();

    if (!supervisorEmail) {
      req.session.flash = {
        type: 'warning',
        message: 'Please select a supervisor before approving the project.',
      };
      return res.redirect('/program/dashboard');
    }

    await pool.query(
      "UPDATE Project SET ProjectStatus = 'Approved', SupervisorEmail = ? WHERE ProjectCode = ?",
      [supervisorEmail, projectCode]
    );

    // Keep Supervisor.ProjectCode synced as modeled in schema
    await pool.query('UPDATE Supervisor SET ProjectCode = ? WHERE SupervisorEmail = ?', [
      projectCode,
      supervisorEmail,
    ]);

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message)
       VALUES (?, 'Program', ?, 'Head of Department (HOD)', ?)`,
      [
        projectCode,
        req.session.user.id,
        `Project approved by HOD and assigned to supervisor (${supervisorEmail}).`,
      ]
    );

    req.session.flash = {
      type: 'success',
      message: `Project ${projectCode} approved and assigned to ${supervisorEmail}.`,
    };
    res.redirect('/program/dashboard');
  } catch (err) {
    next(err);
  }
});

// Reject Proposal (e.g., redundant/cloned project)
router.post('/projects/:code/reject', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const reason = (req.body.Reason || 'Project overlaps with an existing work. Please propose a unique innovation.').trim();

    await pool.query("UPDATE Project SET ProjectStatus = 'Rejected' WHERE ProjectCode = ?", [
      projectCode,
    ]);

    await pool.query(
      `INSERT INTO ProjectInteraction (ProjectCode, SenderRole, SenderId, SenderName, Message)
       VALUES (?, 'Program', ?, 'Head of Department (HOD)', ?)`,
      [projectCode, req.session.user.id, `Proposal Rejected: ${reason}`]
    );

    req.session.flash = {
      type: 'info',
      message: `Project ${projectCode} marked as Rejected.`,
    };
    res.redirect('/program/dashboard');
  } catch (err) {
    next(err);
  }
});

// Toggle Market Promotion for Completed/Innovated Projects
router.post('/projects/:code/promote', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const [rows] = await pool.query('SELECT MarketPromoted FROM Project WHERE ProjectCode = ?', [
      projectCode,
    ]);

    if (rows.length > 0) {
      const nextValue = rows[0].MarketPromoted ? 0 : 1;
      await pool.query('UPDATE Project SET MarketPromoted = ? WHERE ProjectCode = ?', [
        nextValue,
        projectCode,
      ]);

      req.session.flash = {
        type: 'success',
        message: nextValue
          ? `Project ${projectCode} promoted to the Market Innovation Showcase!`
          : `Project ${projectCode} removed from Market Showcase.`,
      };
    }

    res.redirect('/program/dashboard');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
