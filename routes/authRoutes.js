const express = require('express');
const bcrypt = require('bcryptjs');
const { pool, getOptionsWithDepartments } = require('../config/db');

const router = express.Router();

const HOD_EMAIL = process.env.HOD_EMAIL || process.env.PROGRAM_EMAIL || 'hod@rpmusanze.ac.rw';
const HOD_PASSWORD = process.env.HOD_PASSWORD || process.env.PROGRAM_PASSWORD || 'hod123';

// Home / Portal Landing Page
router.get('/', (req, res) => {
  res.render('index', {
    title: 'RP Musanze College - FYP Portal',
  });
});

// Student Registration Form
router.get('/register', async (req, res, next) => {
  try {
    if (req.session.user) return res.redirect('/');
    const options = await getOptionsWithDepartments();
    res.render('register', {
      title: 'Student Registration | RP FYP Portal',
      options,
      formData: {},
    });
  } catch (err) {
    next(err);
  }
});

// Handle Student Registration
router.post('/register', async (req, res, next) => {
  try {
    const {
      StudentRegNumber,
      StudentFirstName,
      StudentLastName,
      StudentGender,
      StudentEmail,
      StudentPhoneNumber,
      OptionCode,
      Password,
      ConfirmPassword,
    } = req.body;

    const regNo = (StudentRegNumber || '').trim().toUpperCase();
    const firstName = (StudentFirstName || '').trim();
    const lastName = (StudentLastName || '').trim();
    const email = (StudentEmail || '').trim().toLowerCase();
    const phone = (StudentPhoneNumber || '').trim();

    const options = await getOptionsWithDepartments();

    const renderError = (message) =>
      res.status(400).render('register', {
        title: 'Student Registration | RP FYP Portal',
        options,
        formData: req.body,
        inlineError: message,
      });

    if (!regNo || !firstName || !lastName || !StudentGender || !email || !phone || !OptionCode || !Password) {
      return renderError('Please fill in all required fields.');
    }

    if (Password.length < 6) {
      return renderError('Password must be at least 6 characters long.');
    }

    if (Password !== ConfirmPassword) {
      return renderError('Passwords do not match.');
    }

    const [existing] = await pool.query(
      `SELECT StudentRegNumber, StudentEmail, StudentPhoneNumber
       FROM Student
       WHERE StudentRegNumber = ? OR StudentEmail = ? OR StudentPhoneNumber = ?`,
      [regNo, email, phone]
    );

    if (existing.length > 0) {
      return renderError('A student with that Registration Number, Email, or Phone Number already exists.');
    }

    const hashedPassword = await bcrypt.hash(Password, 10);

    await pool.query(
      `INSERT INTO Student
       (StudentRegNumber, StudentFirstName, StudentLastName, StudentGender, StudentEmail, StudentPhoneNumber, StudentPassword, OptionCode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [regNo, firstName, lastName, StudentGender, email, phone, hashedPassword, OptionCode]
    );

    // Keep Option.StudentRegNumber populated if null
    await pool.query(
      'UPDATE `Option` SET StudentRegNumber = ? WHERE OptionCode = ? AND StudentRegNumber IS NULL',
      [regNo, OptionCode]
    );

    req.session.flash = {
      type: 'success',
      message: `Account created successfully for ${regNo}. You can now log in with your Registration Number and Password.`,
    };
    res.redirect('/login');
  } catch (err) {
    next(err);
  }
});

// Login Page
router.get('/login', (req, res) => {
  if (req.session.user) {
    if (req.session.user.role === 'Student') return res.redirect('/student/dashboard');
    if (req.session.user.role === 'Supervisor') return res.redirect('/supervisor/dashboard');
    return res.redirect('/program/dashboard');
  }
  res.render('login', {
    title: 'Login | RP FYP Portal',
    activeTab: req.query.role || 'student',
  });
});

// Handle Login for Student, Supervisor, or HOD
router.post('/login', async (req, res, next) => {
  try {
    const role = req.body.role || 'student';

    if (role === 'student') {
      const regNo = (req.body.StudentRegNumber || '').trim().toUpperCase();
      const password = req.body.Password || '';

      if (!regNo || !password) {
        req.session.flash = { type: 'danger', message: 'Enter both Registration Number and Password.' };
        return res.redirect('/login?role=student');
      }

      const [rows] = await pool.query(
        `SELECT s.*, o.OptionName
         FROM Student s
         LEFT JOIN \`Option\` o ON s.OptionCode = o.OptionCode
         WHERE s.StudentRegNumber = ?`,
        [regNo]
      );

      if (rows.length === 0 || !(await bcrypt.compare(password, rows[0].StudentPassword))) {
        req.session.flash = { type: 'danger', message: 'Invalid Registration Number or Password.' };
        return res.redirect('/login?role=student');
      }

      const student = rows[0];
      req.session.user = {
        role: 'Student',
        id: student.StudentRegNumber,
        name: `${student.StudentFirstName} ${student.StudentLastName}`,
        email: student.StudentEmail,
        optionCode: student.OptionCode,
        optionName: student.OptionName,
      };
      return res.redirect('/student/dashboard');
    }

    if (role === 'supervisor') {
      const email = (req.body.SupervisorEmail || '').trim().toLowerCase();
      const password = req.body.Password || '';

      const [rows] = await pool.query('SELECT * FROM Supervisor WHERE SupervisorEmail = ?', [email]);
      if (rows.length === 0 || !(await bcrypt.compare(password, rows[0].SupervisorPassword))) {
        req.session.flash = { type: 'danger', message: 'Invalid Supervisor email or password.' };
        return res.redirect('/login?role=supervisor');
      }

      const sup = rows[0];
      req.session.user = {
        role: 'Supervisor',
        id: sup.SupervisorEmail,
        name: `${sup.SupervisorFirstName} ${sup.SupervisorLastName}`,
        email: sup.SupervisorEmail,
      };
      return res.redirect('/supervisor/dashboard');
    }

    if (role === 'hod' || role === 'program') {
      const email = (req.body.HodEmail || req.body.ProgramEmail || '').trim().toLowerCase();
      const password = req.body.Password || '';

      if (email !== HOD_EMAIL.toLowerCase() || password !== HOD_PASSWORD) {
        req.session.flash = { type: 'danger', message: 'Invalid HOD credentials.' };
        return res.redirect('/login?role=hod');
      }

      req.session.user = {
        role: 'HOD',
        id: HOD_EMAIL,
        name: 'Head of Department',
        email: HOD_EMAIL,
      };
      return res.redirect('/program/dashboard');
    }

    res.redirect('/login');
  } catch (err) {
    next(err);
  }
});

// Logout
router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

module.exports = router;
