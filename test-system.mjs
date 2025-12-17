import Database from './database/db-operations.mjs';

async function testSystem() {
  const db = new Database();
  
  try {
    console.log('开始测试360度评价系统...');
    await db.connect();
    
    // 测试1: 用户登录验证
    console.log('\n=== 测试1: 用户登录验证 ===');
    const user = await db.validateUser('CEO001', '123');
    console.log('登录用户信息:', user ? {
      id: user.id,
      empId: user.emp_id,
      name: user.name,
      department: user.department_name,
      role: user.role_name
    } : '登录失败');
    
    // 测试2: 权限检查
    console.log('\n=== 测试2: 权限检查 ===');
    const hasPermission = await db.checkPermission(user.id, 'evaluation', 'create');
    console.log('是否有创建评价权限:', hasPermission);
    
    // 测试3: 获取评价维度
    console.log('\n=== 测试3: 获取评价维度 ===');
    const dimensions = await db.getEvaluationDimensions(1);
    console.log('自我评价表维度:', dimensions.map(d => ({
      name: d.dimension_name,
      weight: d.weight,
      maxScore: d.max_score
    })));
    
    // 测试4: 创建评价记录
    console.log('\n=== 测试4: 创建评价记录 ===');
    const recordResult = await db.run(`
      INSERT INTO evaluation_records (evaluator_id, evaluatee_id, template_id, status, start_time)
      VALUES (?, ?, ?, 'draft', ?)
    `, [user.id, 2, 1, new Date().toISOString()]);
    console.log('创建评价记录ID:', recordResult.id);
    
    // 测试5: 保存评价分数
    console.log('\n=== 测试5: 保存评价分数 ===');
    await db.saveEvaluationScores(recordResult.id, [
      { dimension_id: 1, score: 4, comment: '工作能力强' },
      { dimension_id: 2, score: 5, comment: '态度认真' },
      { dimension_id: 3, score: 4, comment: '团队协作好' }
    ]);
    console.log('评价分数保存成功');
    
    // 测试6: 计算总分
    console.log('\n=== 测试6: 计算总分 ===');
    const totalScore = await db.calculateTotalScore(recordResult.id);
    console.log('评价总分:', totalScore);
    
    // 测试7: 提交评价记录
    console.log('\n=== 测试7: 提交评价记录 ===');
    await db.updateEvaluationStatus(recordResult.id, 'submitted', totalScore);
    console.log('评价记录提交成功');
    
    // 测试8: 获取评价记录
    console.log('\n=== 测试8: 获取评价记录 ===');
    const records = await db.getEvaluationRecords(user.id, 'submitted');
    console.log('用户已提交评价记录数:', records.length);
    
    // 测试9: 部门员工列表
    console.log('\n=== 测试9: 部门员工列表 ===');
    const employees = await db.getDepartmentEmployees(2);
    console.log('维修工程部员工数:', employees.length);
    
    // 测试10: 待评价人员列表
    console.log('\n=== 测试10: 待评价人员列表 ===');
    const targets = await db.getEvaluationTargets(user.id);
    console.log('可评价人员数:', targets.length);
    
    // 测试11: 统计数据计算
    console.log('\n=== 测试11: 统计数据计算 ===');
    const stats = await db.calculateStatistics(2, '2024-01-01', '2024-12-31');
    console.log('统计数据:', stats);
    
    // 测试12: 操作日志记录
    console.log('\n=== 测试12: 操作日志记录 ===');
    await db.logOperation(user.id, 'TEST', 'test_table', 1, { action: 'system_test' });
    console.log('操作日志记录成功');
    
    // 测试13: 登录日志记录
    console.log('\n=== 测试13: 登录日志记录 ===');
    await db.logLogin(user.id, user.emp_id, true, null, '127.0.0.1', 'Test Browser');
    console.log('登录日志记录成功');
    
    console.log('\n✅ 所有测试通过！360度评价系统运行正常。');
    
  } catch (error) {
    console.error('\n❌ 测试失败:', error);
  } finally {
    await db.close();
  }
}

// 如果直接运行此文件，则执行测试
if (import.meta.url === `file://${process.argv[1]}`) {
  testSystem();
}

export default testSystem;