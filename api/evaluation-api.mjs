import express from 'express';
import Database from './database/db-operations.mjs';

const app = express();
const db = new Database();

app.use(express.json());

// 中间件：用户身份验证
async function authenticateUser(req, res, next) {
  try {
    const empId = req.headers['x-emp-id'];
    const password = req.headers['x-password'];
    
    if (!empId || !password) {
      return res.status(401).json({ error: '需要提供工号和密码' });
    }
    
    const user = await db.validateUser(empId, password);
    if (!user) {
      return res.status(401).json({ error: '工号或密码错误' });
    }
    
    req.user = user;
    next();
  } catch (error) {
    console.error('身份验证失败:', error);
    res.status(500).json({ error: '身份验证失败' });
  }
}

// 中间件：权限检查
function requirePermission(resource, action) {
  return async (req, res, next) => {
    try {
      const hasPermission = await db.checkPermission(req.user.id, resource, action);
      if (!hasPermission) {
        return res.status(403).json({ error: '没有权限访问此资源' });
      }
      next();
    } catch (error) {
      console.error('权限检查失败:', error);
      res.status(500).json({ error: '权限检查失败' });
    }
  };
}

// 用户登录
app.post('/api/login', async (req, res) => {
  try {
    await db.connect();
    const { empId, password, ipAddress, userAgent } = req.body;
    
    if (!empId || !password) {
      return res.status(400).json({ error: '工号和密码不能为空' });
    }
    
    const user = await db.validateUser(empId, password);
    if (!user) {
      await db.logLogin(null, empId, false, '密码错误', ipAddress, userAgent);
      return res.status(401).json({ error: '工号或密码错误' });
    }
    
    res.json({
      success: true,
      user: {
        id: user.id,
        empId: user.emp_id,
        name: user.name,
        department: user.department_name,
        position: user.position,
        role: user.role_name
      }
    });
  } catch (error) {
    console.error('登录失败:', error);
    res.status(500).json({ error: '登录失败' });
  } finally {
    await db.close();
  }
});

// 获取当前用户信息
app.get('/api/user/profile', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    res.json({
      success: true,
      user: req.user
    });
  } catch (error) {
    console.error('获取用户信息失败:', error);
    res.status(500).json({ error: '获取用户信息失败' });
  } finally {
    await db.close();
  }
});

// 获取用户评价记录
app.get('/api/evaluation/records', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { status } = req.query;
    
    const records = await db.getEvaluationRecords(req.user.id, status);
    
    res.json({
      success: true,
      records
    });
  } catch (error) {
    console.error('获取评价记录失败:', error);
    res.status(500).json({ error: '获取评价记录失败' });
  } finally {
    await db.close();
  }
});

// 获取评价维度
app.get('/api/evaluation/templates/:templateId/dimensions', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { templateId } = req.params;
    
    const dimensions = await db.getEvaluationDimensions(templateId);
    
    res.json({
      success: true,
      dimensions
    });
  } catch (error) {
    console.error('获取评价维度失败:', error);
    res.status(500).json({ error: '获取评价维度失败' });
  } finally {
    await db.close();
  }
});

// 创建评价记录
app.post('/api/evaluation/records', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { evaluateeId, templateId, isAnonymous = false } = req.body;
    
    // 检查权限
    const hasPermission = await db.checkPermission(req.user.id, 'evaluation', 'create');
    if (!hasPermission) {
      return res.status(403).json({ error: '没有创建评价的权限' });
    }
    
    // 检查是否已经存在相同的评价记录
    const existing = await db.get(`
      SELECT * FROM evaluation_records 
      WHERE evaluator_id = ? AND evaluatee_id = ? AND template_id = ?
    `, [req.user.id, evaluateeId, templateId]);
    
    if (existing) {
      return res.status(400).json({ error: '已存在相同的评价记录' });
    }
    
    // 创建评价记录
    const result = await db.run(`
      INSERT INTO evaluation_records 
      (evaluator_id, evaluatee_id, template_id, status, is_anonymous, start_time)
      VALUES (?, ?, ?, 'draft', ?, ?)
    `, [req.user.id, evaluateeId, templateId, isAnonymous ? 1 : 0, new Date().toISOString()]);
    
    // 记录操作日志
    await db.logOperation(req.user.id, 'CREATE', 'evaluation_records', result.id, 
      { action: 'create_evaluation_record', evaluateeId, templateId });
    
    res.json({
      success: true,
      recordId: result.id
    });
  } catch (error) {
    console.error('创建评价记录失败:', error);
    res.status(500).json({ error: '创建评价记录失败' });
  } finally {
    await db.close();
  }
});

// 保存评价分数
app.post('/api/evaluation/records/:recordId/scores', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { recordId } = req.params;
    const { scores } = req.body;
    
    // 验证评价记录属于当前用户
    const record = await db.get('SELECT * FROM evaluation_records WHERE id = ? AND evaluator_id = ?', 
      [recordId, req.user.id]);
    
    if (!record) {
      return res.status(404).json({ error: '评价记录不存在或无权限访问' });
    }
    
    if (record.status === 'submitted') {
      return res.status(400).json({ error: '已提交的记录不能修改' });
    }
    
    // 保存评价分数
    await db.saveEvaluationScores(recordId, scores);
    
    // 计算总分
    const totalScore = await db.calculateTotalScore(recordId);
    
    // 记录操作日志
    await db.logOperation(req.user.id, 'UPDATE', 'evaluation_scores', recordId, 
      { action: 'save_evaluation_scores', scores });
    
    res.json({
      success: true,
      totalScore
    });
  } catch (error) {
    console.error('保存评价分数失败:', error);
    res.status(500).json({ error: '保存评价分数失败' });
  } finally {
    await db.close();
  }
});

// 提交评价记录
app.post('/api/evaluation/records/:recordId/submit', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { recordId } = req.params;
    
    // 验证评价记录
    const record = await db.get('SELECT * FROM evaluation_records WHERE id = ? AND evaluator_id = ?', 
      [recordId, req.user.id]);
    
    if (!record) {
      return res.status(404).json({ error: '评价记录不存在' });
    }
    
    if (record.status === 'submitted') {
      return res.status(400).json({ error: '记录已提交' });
    }
    
    // 计算总分
    const totalScore = await db.calculateTotalScore(recordId);
    
    // 更新状态
    await db.updateEvaluationStatus(recordId, 'submitted', totalScore);
    
    // 记录操作日志
    await db.logOperation(req.user.id, 'UPDATE', 'evaluation_records', recordId, 
      { action: 'submit_evaluation_record', totalScore });
    
    res.json({
      success: true,
      totalScore
    });
  } catch (error) {
    console.error('提交评价记录失败:', error);
    res.status(500).json({ error: '提交评价记录失败' });
  } finally {
    await db.close();
  }
});

// 获取部门员工列表
app.get('/api/departments/:departmentId/employees', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    const { departmentId } = req.params;
    
    const employees = await db.getDepartmentEmployees(departmentId);
    
    res.json({
      success: true,
      employees
    });
  } catch (error) {
    console.error('获取部门员工列表失败:', error);
    res.status(500).json({ error: '获取部门员工列表失败' });
  } finally {
    await db.close();
  }
});

// 获取待评价人员列表
app.get('/api/evaluation/targets', authenticateUser, async (req, res) => {
  try {
    await db.connect();
    
    const targets = await db.getEvaluationTargets(req.user.id);
    
    res.json({
      success: true,
      targets
    });
  } catch (error) {
    console.error('获取待评价人员列表失败:', error);
    res.status(500).json({ error: '获取待评价人员列表失败' });
  } finally {
    await db.close();
  }
});

// 错误处理中间件
app.use((err, req, res, next) => {
  console.error('服务器错误:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// 404处理
app.use((req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

const PORT = process.env.PORT || 8081;
app.listen(PORT, () => {
  console.log(`360度评价系统API服务器运行在 http://localhost:${PORT}`);
});

export default app;