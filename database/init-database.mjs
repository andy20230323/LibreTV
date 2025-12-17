import sqlite3 from 'sqlite3';
import bcrypt from 'bcrypt';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 数据库文件路径
const DB_PATH = path.join(__dirname, 'evaluation_system.db');

// Promise封装sqlite3
function createDB() {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(DB_PATH, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve(db);
      }
    });
  });
}

// 执行SQL语句
function runSQL(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) {
        reject(err);
      } else {
        resolve({ id: this.lastID, changes: this.changes });
      }
    });
  });
}

// 查询单条记录
function getOneSQL(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
}

// 查询多条记录
function getAllSQL(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
}

// 创建所有表结构
async function createTables(db) {
  console.log('开始创建数据表...');
  
  // 1. departments表 - 部门信息
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      parent_id INTEGER,
      manager_id INTEGER,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (parent_id) REFERENCES departments(id),
      FOREIGN KEY (manager_id) REFERENCES users(id)
    )
  `);
  
  // 2. roles表 - 角色定义
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      level INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  // 3. users表 - 员工信息
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      emp_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      department_id INTEGER,
      position TEXT,
      role_id INTEGER,
      password_hash TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      is_active BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (department_id) REFERENCES departments(id),
      FOREIGN KEY (role_id) REFERENCES roles(id)
    )
  `);
  
  // 4. permissions表 - 权限矩阵
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL,
      resource TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (role_id) REFERENCES roles(id),
      UNIQUE(role_id, resource, action)
    )
  `);
  
  // 5. evaluation_templates表 - 评价表配置
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS evaluation_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      type INTEGER NOT NULL, -- 1:自我评价, 2:下属评价, 3:同事评价, 4:上级评价
      is_active BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  
  // 6. evaluation_dimensions表 - 评价维度和权重
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS evaluation_dimensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id INTEGER NOT NULL,
      dimension_name TEXT NOT NULL,
      description TEXT,
      weight DECIMAL(5,2) NOT NULL,
      max_score INTEGER DEFAULT 5,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (template_id) REFERENCES evaluation_templates(id)
    )
  `);
  
  // 7. evaluation_records表 - 评价记录
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS evaluation_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evaluator_id INTEGER NOT NULL,
      evaluatee_id INTEGER NOT NULL,
      template_id INTEGER NOT NULL,
      status TEXT DEFAULT 'draft', -- draft, submitted, archived
      total_score DECIMAL(5,2),
      start_time DATETIME,
      submit_time DATETIME,
      is_anonymous BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (evaluator_id) REFERENCES users(id),
      FOREIGN KEY (evaluatee_id) REFERENCES users(id),
      FOREIGN KEY (template_id) REFERENCES evaluation_templates(id)
    )
  `);
  
  // 8. evaluation_scores表 - 存储具体的评分数据
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS evaluation_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_id INTEGER NOT NULL,
      dimension_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (record_id) REFERENCES evaluation_records(id),
      FOREIGN KEY (dimension_id) REFERENCES evaluation_dimensions(id)
    )
  `);
  
  // 9. statistics_results表 - 最终统计结果缓存
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS statistics_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      overall_score DECIMAL(5,2),
      dimension_scores TEXT, -- JSON格式存储各维度分数
      ranking INTEGER,
      participant_count INTEGER,
      computed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      UNIQUE(user_id, period_start, period_end)
    )
  `);
  
  // 10. operation_logs表 - 操作日志
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS operation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      operation_type TEXT NOT NULL,
      table_name TEXT,
      record_id INTEGER,
      operation_details TEXT, -- JSON格式
      ip_address TEXT,
      user_agent TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  
  // 11. login_logs表 - 登录日志
  await runSQL(db, `
    CREATE TABLE IF NOT EXISTS login_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      emp_id TEXT,
      ip_address TEXT,
      user_agent TEXT,
      login_time DATETIME DEFAULT CURRENT_TIMESTAMP,
      logout_time DATETIME,
      is_successful BOOLEAN DEFAULT 1,
      failure_reason TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  
  console.log('所有数据表创建完成');
}

// 创建索引
async function createIndexes(db) {
  console.log('开始创建索引...');
  
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_users_emp_id ON users(emp_id)',
    'CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id)',
    'CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_records_evaluator ON evaluation_records(evaluator_id)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_records_evaluatee ON evaluation_records(evaluatee_id)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_records_status ON evaluation_records(status)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_scores_record ON evaluation_scores(record_id)',
    'CREATE INDEX IF NOT EXISTS idx_statistics_results_user ON statistics_results(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_operation_logs_user ON operation_logs(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_login_logs_user ON login_logs(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_login_logs_time ON login_logs(login_time)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_templates_type ON evaluation_templates(type)',
    'CREATE INDEX IF NOT EXISTS idx_evaluation_dimensions_template ON evaluation_dimensions(template_id)'
  ];
  
  for (const index of indexes) {
    await runSQL(db, index);
  }
  
  console.log('所有索引创建完成');
}

// 初始化基础数据
async function initializeData(db) {
  console.log('开始初始化基础数据...');
  
  // 密码哈希
  const hashedPassword = await bcrypt.hash('123', 10);
  
  // 1. 插入部门数据
  const departments = [
    { name: '总部', parent_id: null, description: '公司总部' },
    { name: '维修工程部', parent_id: 1, description: '负责设备维修和保养' },
    { name: '技术部', parent_id: 2, description: '技术支持和研发' },
    { name: '运营部', parent_id: 2, description: '日常运营管理' },
    { name: '质量部', parent_id: 2, description: '质量控制' }
  ];
  
  for (const dept of departments) {
    await runSQL(db, 
      'INSERT OR IGNORE INTO departments (name, parent_id, description) VALUES (?, ?, ?)',
      [dept.name, dept.parent_id, dept.description]
    );
  }
  
  // 2. 插入角色数据
  const roles = [
    { name: '总经理', description: '总经理', level: 1 },
    { name: '副总经理', description: '副总经理', level: 2 },
    { name: '部门经理', description: '部门经理', level: 3 },
    { name: '副经理', description: '副经理', level: 4 },
    { name: '主管', description: '主管', level: 5 },
    { name: '高级工程师', description: '高级工程师', level: 6 },
    { name: '工程师', description: '工程师', level: 7 },
    { name: '技术员', description: '技术员', level: 8 }
  ];
  
  for (const role of roles) {
    await runSQL(db, 
      'INSERT OR IGNORE INTO roles (name, description, level) VALUES (?, ?, ?)',
      [role.name, role.description, role.level]
    );
  }
  
  // 3. 获取部门ID映射
  const deptMap = {};
  const deptRows = await getAllSQL(db, 'SELECT id, name FROM departments');
  deptRows.forEach(row => {
    deptMap[row.name] = row.id;
  });
  
  // 4. 获取角色ID映射
  const roleMap = {};
  const roleRows = await getAllSQL(db, 'SELECT id, name FROM roles');
  roleRows.forEach(row => {
    roleMap[row.name] = row.id;
  });
  
  // 5. 插入用户数据
  const users = [
    // 总经理
    { emp_id: 'CEO001', name: '张总', department_id: deptMap['总部'], position: '总经理', role_id: roleMap['总经理'] },
    
    // 副总经理
    { emp_id: 'VP001', name: '李副总', department_id: deptMap['维修工程部'], position: '副总经理', role_id: roleMap['副总经理'] },
    { emp_id: 'VP002', name: '王副总', department_id: deptMap['维修工程部'], position: '副总经理', role_id: roleMap['副总经理'] },
    
    // 部门经理 (15名)
    { emp_id: 'MGR001', name: '陈经理', department_id: deptMap['技术部'], position: '技术部经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR002', name: '刘经理', department_id: deptMap['运营部'], position: '运营部经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR003', name: '赵经理', department_id: deptMap['质量部'], position: '质量部经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR004', name: '孙经理', department_id: deptMap['维修工程部'], position: '维修部经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR005', name: '周经理', department_id: deptMap['技术部'], position: '研发经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR006', name: '吴经理', department_id: deptMap['技术部'], position: '产品经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR007', name: '郑经理', department_id: deptMap['运营部'], position: '运营经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR008', name: '马经理', department_id: deptMap['运营部'], position: '项目管理经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR009', name: '朱经理', department_id: deptMap['质量部'], position: '质量经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR010', name: '胡经理', department_id: deptMap['质量部'], position: '测试经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR011', name: '林经理', department_id: deptMap['维修工程部'], position: '设备经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR012', name: '郭经理', department_id: deptMap['维修工程部'], position: '维护经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR013', name: '何经理', department_id: deptMap['技术部'], position: '架构经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR014', name: '高经理', department_id: deptMap['运营部'], position: '客户经理', role_id: roleMap['部门经理'] },
    { emp_id: 'MGR015', name: '梁经理', department_id: deptMap['质量部'], position: '合规经理', role_id: roleMap['部门经理'] }
  ];
  
  for (const user of users) {
    await runSQL(db, `
      INSERT OR IGNORE INTO users (emp_id, name, department_id, position, role_id, password_hash) 
      VALUES (?, ?, ?, ?, ?, ?)
    `, [user.emp_id, user.name, user.department_id, user.position, user.role_id, hashedPassword]);
  }
  
  // 6. 生成约200名员工数据
  const employeeNames = [
    '张三', '李四', '王五', '赵六', '孙七', '周八', '吴九', '郑十',
    '陈一', '刘二', '张三二', '李四二', '王五二', '赵六二', '孙七二',
    '周八二', '吴九二', '郑十二', '陈一二', '刘二二', '张三三', '李四三',
    '王五三', '赵六三', '孙七三', '周八三', '吴九三', '郑十三', '陈一三', '刘二三'
  ];
  
  const positions = ['高级工程师', '工程师', '技术员', '维护员', '质检员', '技术专家', '维护工程师'];
  const employeeRoles = ['高级工程师', '工程师', '技术员'];
  
  let empCounter = 1;
  for (let deptId of [deptMap['技术部'], deptMap['运营部'], deptMap['质量部'], deptMap['维修工程部']]) {
    for (let i = 0; i < 50; i++) {
      const name = employeeNames[i % employeeNames.length] + (empCounter > 30 ? empCounter : '');
      const position = positions[Math.floor(Math.random() * positions.length)];
      const role = employeeRoles[Math.floor(Math.random() * employeeRoles.length)];
      const empId = `EMP${String(empCounter).padStart(3, '0')}`;
      
      await runSQL(db, `
        INSERT OR IGNORE INTO users (emp_id, name, department_id, position, role_id, password_hash) 
        VALUES (?, ?, ?, ?, ?, ?)
      `, [
        empId, name, deptId, position, roleMap[role], hashedPassword
      ]);
      
      empCounter++;
    }
  }
  
  console.log('用户数据初始化完成');
  
  // 7. 插入权限数据
  const permissions = [
    // 总经理权限
    { role_id: roleMap['总经理'], resource: 'all', action: 'all' },
    // 副总经理权限
    { role_id: roleMap['副总经理'], resource: 'evaluation', action: 'view_all' },
    { role_id: roleMap['副总经理'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['副总经理'], resource: 'statistics', action: 'view' },
    // 部门经理权限
    { role_id: roleMap['部门经理'], resource: 'evaluation', action: 'view_department' },
    { role_id: roleMap['部门经理'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['部门经理'], resource: 'statistics', action: 'view' },
    // 其他角色权限
    { role_id: roleMap['副经理'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['主管'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['高级工程师'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['工程师'], resource: 'evaluation', action: 'create' },
    { role_id: roleMap['技术员'], resource: 'evaluation', action: 'create' }
  ];
  
  for (const perm of permissions) {
    await runSQL(db, `
      INSERT OR IGNORE INTO permissions (role_id, resource, action) 
      VALUES (?, ?, ?)
    `, [perm.role_id, perm.resource, perm.action]);
  }
  
  // 8. 插入评价模板数据
  const templates = [
    { name: '自我评价表', description: '员工自我评价', type: 1 },
    { name: '下级评价表', description: '下级对上级评价', type: 2 },
    { name: '同事评价表', description: '同级之间评价', type: 3 },
    { name: '上级评价表', description: '上级对下级评价', type: 4 }
  ];
  
  for (const template of templates) {
    await runSQL(db, `
      INSERT OR IGNORE INTO evaluation_templates (name, description, type) 
      VALUES (?, ?, ?)
    `, [template.name, template.description, template.type]);
  }
  
  // 9. 获取模板ID
  const templateMap = {};
  const templateRows = await getAllSQL(db, 'SELECT id, type FROM evaluation_templates');
  templateRows.forEach(row => {
    templateMap[row.type] = row.id;
  });
  
  // 10. 插入评价维度数据
  const dimensions = [
    // 自我评价维度
    { template_id: templateMap[1], dimension_name: '工作能力', description: '专业技能和工作能力', weight: 30.0, max_score: 5 },
    { template_id: templateMap[1], dimension_name: '工作态度', description: '工作积极性和责任心', weight: 25.0, max_score: 5 },
    { template_id: templateMap[1], dimension_name: '团队协作', description: '与同事协作能力', weight: 20.0, max_score: 5 },
    { template_id: templateMap[1], dimension_name: '学习成长', description: '学习能力和成长潜力', weight: 15.0, max_score: 5 },
    { template_id: templateMap[1], dimension_name: '创新贡献', description: '创新思维和贡献度', weight: 10.0, max_score: 5 },
    
    // 下级评价维度
    { template_id: templateMap[2], dimension_name: '领导能力', description: '领导和管理能力', weight: 35.0, max_score: 5 },
    { template_id: templateMap[2], dimension_name: '沟通协调', description: '沟通和协调能力', weight: 25.0, max_score: 5 },
    { template_id: templateMap[2], dimension_name: '决策判断', description: '决策和判断能力', weight: 20.0, max_score: 5 },
    { template_id: templateMap[2], dimension_name: '人才培养', description: '人才培养和指导', weight: 15.0, max_score: 5 },
    { template_id: templateMap[2], dimension_name: '目标达成', description: '目标设定和达成', weight: 5.0, max_score: 5 },
    
    // 同事评价维度
    { template_id: templateMap[3], dimension_name: '协作配合', description: '团队协作和配合', weight: 30.0, max_score: 5 },
    { template_id: templateMap[3], dimension_name: '沟通能力', description: '沟通表达和理解', weight: 25.0, max_score: 5 },
    { template_id: templateMap[3], dimension_name: '专业能力', description: '专业技能和水平', weight: 20.0, max_score: 5 },
    { template_id: templateMap[3], dimension_name: '工作态度', description: '工作积极性和态度', weight: 15.0, max_score: 5 },
    { template_id: templateMap[3], dimension_name: '可靠性', description: '工作的可靠性和稳定性', weight: 10.0, max_score: 5 },
    
    // 上级评价维度
    { template_id: templateMap[4], dimension_name: '执行能力', description: '任务执行和落实', weight: 30.0, max_score: 5 },
    { template_id: templateMap[4], dimension_name: '工作质量', description: '工作成果和质量', weight: 25.0, max_score: 5 },
    { template_id: templateMap[4], dimension_name: '责任心', description: '责任感和主动性', weight: 20.0, max_score: 5 },
    { template_id: templateMap[4], dimension_name: '学习能力', description: '学习和适应能力', weight: 15.0, max_score: 5 },
    { template_id: templateMap[4], dimension_name: '团队贡献', description: '对团队的贡献', weight: 10.0, max_score: 5 }
  ];
  
  for (const dimension of dimensions) {
    await runSQL(db, `
      INSERT OR IGNORE INTO evaluation_dimensions (template_id, dimension_name, description, weight, max_score) 
      VALUES (?, ?, ?, ?, ?)
    `, [dimension.template_id, dimension.dimension_name, dimension.description, dimension.weight, dimension.max_score]);
  }
  
  console.log('评价维度初始化完成');
  console.log('基础数据初始化完成！');
}

// 主函数
async function main() {
  try {
    console.log('开始初始化360度评价系统数据库...');
    
    const db = await createDB();
    
    // 开启外键约束
    await runSQL(db, 'PRAGMA foreign_keys = ON');
    
    await createTables(db);
    await createIndexes(db);
    await initializeData(db);
    
    // 关闭数据库连接
    db.close();
    
    console.log('360度评价系统数据库初始化完成！');
    console.log(`数据库文件位置: ${DB_PATH}`);
    console.log('默认用户名和密码:');
    console.log('- 所有用户默认密码: 123');
  } catch (error) {
    console.error('数据库初始化失败:', error);
    process.exit(1);
  }
}

// 如果直接运行此文件，则执行初始化
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export default {
  createDB,
  runSQL,
  getOneSQL,
  getAllSQL
};