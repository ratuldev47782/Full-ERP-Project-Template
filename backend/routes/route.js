/**
 * backend/routes/route.js
 *
 * Every API route of the project, defined in this single file.
 * Mounted at /api by server.js, so the paths below are relative to /api.
 */

const express = require('express');

const userController = require('../controllers/userControllers/userController');
const adminController = require('../controllers/userControllers/adminController');
const styleController = require('../controllers/DevelopmentControllers/styleController');
const bomController = require('../controllers/DevelopmentControllers/bomController');
const poController = require('../controllers/DevelopmentControllers/poController');
const { authMiddleware, adminMiddleware } = require('../middleware/authMiddleware');

const router = express.Router();

// ---- Authentication (login returns the user; the browser keeps it in localStorage) ----
router.post('/auth/register', userController.uploadProfilePicture, userController.registerUser);
router.post('/auth/login', userController.loginUser);

// ---- Admin only (designation = Admin), guarded by the x-user-id header ----
router.get('/users', adminMiddleware, adminController.listUsers);
router.patch('/users/:id', adminMiddleware, adminController.updateUser);
router.delete('/users/:id', adminMiddleware, adminController.deleteUser);

// ---- Development: R&D Style List (any signed-in user) ----
// '/styles/check' must stay above any future '/styles/:id' GET route.
router.get('/styles/check', authMiddleware, styleController.checkStyle);
router.get('/styles', authMiddleware, styleController.listStyles);
router.post('/styles', authMiddleware, styleController.uploadStyleImage, styleController.createStyle);
router.patch('/styles/:id', authMiddleware, styleController.uploadStyleImage, styleController.updateStyle);
// Delete: only when the style has no PO and no BOM (creator or admin).
router.delete('/styles/:id', authMiddleware, styleController.deleteStyle);

// ---- Development: BOM Registration (keyed by style no + model code + season; needs express.json()) ----
router.get('/bom', authMiddleware, bomController.getBom);
router.put('/bom', authMiddleware, bomController.saveBom);
// Delete: only when no PO uses the style (creator or admin). Query: styleNo, modelCode, season.
router.delete('/bom', authMiddleware, bomController.deleteBom);

// ---- Development: Material Purchase Orders (created from the BOMs; needs express.json()) ----
// The fixed paths below ('/po/customers' etc.) must stay above any future '/po/:id' GET route.
router.get('/po/customers', authMiddleware, poController.listCustomers);
router.get('/po/suppliers', authMiddleware, poController.listSuppliers);
router.get('/po/materials', authMiddleware, poController.listMaterials);
router.get('/po', authMiddleware, poController.listPos);
router.post('/po', authMiddleware, poController.createPo);
router.patch('/po/:id/cancel', authMiddleware, poController.cancelPo);
// Delete: removes the whole PO with all its lines (creator or admin).
router.delete('/po/:id', authMiddleware, poController.deletePo);

module.exports = router;