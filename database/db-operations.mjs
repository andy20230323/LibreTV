import sqlite3 from 'sqlite3';
import bcrypt from 'bcrypt';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'evaluation_system.db');

class Database {
  constructor() {
    this.db = null;
  }

  // 连接数据库
  async connect() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(DB_PATH, (err) => {
        if (err) {
          reject(err);
        } else {
          // 开启外键约束
          this.db.run('PRAGMA foreign_keys = ON');
          resolve(this.db);
        }
      });
    });
  }

  // 执行SQL语句（INSERT, UPDATE, DELETE）
  async run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function(err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  // 查询单条记录
  async get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  // 查询多条记录
  async all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  // 开始事务
  async beginTransaction() {
    await this.run('BEGIN TRANSACTION');
  }

  // 提交事务
  async commit() {
    await this.run('COMMIT');
  }

  // 回滚事务
  async rollback() {
    await this.run('ROLLBACK');
  }

  // 关闭数据库连接
  async close() {
    return new Promise((resolve, reject) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      } else {
        resolve();
      }
    });
  }

  // 用户登录验证
  async validateUser(empId, password) {
    const user = await this.get(`
      SELECT u.*, r.name as role_name, d.name as department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.emp_id = ? AND u.is_active = 1
    `, [empId]);

    if (!user) {
      return null;
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return null;
    }

    // 记录登录日志
    await this.logLogin(user.id, empId, true, null);

    // 返回用户信息（不包含密码哈希）
    delete user.password_hash;
    return user;
  }

  // 记录登录日志
  async logLogin(userId, empId, isSuccessful, failureReason, ipAddress = null, userAgent = null) {
    await this.run(`
      INSERT INTO login_logs (user_id, emp_id, is_successful, failure_reason, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [userId, empId, isSuccessful ? 1 : 0, failureReason, ipAddress, userAgent]);
  }

  // 记录操作日志
  async logOperation(userId, operationType, tableName, recordId, operationDetails, ipAddress = null, userAgent = null) {
    await this.run(`
      INSERT INTO operation_logs (user_id, operation_type, table_name, record_id, operation_details, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      userId, operationType, tableName, recordId, 
      JSON.stringify(operationDetails), ipAddress, userAgent
    ]);
  }

  // 获取用户评价记录
  async getEvaluationRecords(evaluatorId, status = null) {
    let sql = `
      SELECT er.*, 
             u1.name as evaluator_name, u1.emp_id as evaluator_emp_id,
             u2.name as evaluatee_name, u2.emp_id as evaluatee_emp_id,
             et.name as template_name
      FROM evaluation_records er
      LEFT JOIN users u1 ON er.evaluator_id = u1.id
      LEFT JOIN users u2 ON er.evaluatee_id = u2.id
      LEFT JOIN evaluation_templates et ON er.template_id = et.id
      WHERE er.evaluator_id = ?
    `;
    
    const params = [evaluatorId];
    
    if (status) {
      sql += ' AND er.status = ?';
      params.push(status);
    }
    
    sql += ' ORDER BY er.created_at DESC';
    
    return await this.all(sql, params);
  }

  // 获取评价维度
  async getEvaluationDimensions(templateId) {
    return await this.all(`
      SELECT * FROM evaluation_dimensions
      WHERE template_id = ?
      ORDER BY id
    `, [templateId]);
  }

  // 保存评价分数
  async saveEvaluationScores(recordId, scores) {
    try {
      await this.beginTransaction();
      
      // 先删除已存在的分数
      await this.run('DELETE FROM evaluation_scores WHERE record_id = ?', [recordId]);
      
      // 插入新的分数
      for (const score of scores) {
        await this.run(`
          INSERT INTO evaluation_scores (record_id, dimension_id, score, comment)
          VALUES (?, ?, ?, ?)
        `, [recordId, score.dimension_id, score.score, score.comment || null]);
      }
      
      await this.commit();
      return true;
    } catch (error) {
      await this.rollback();
      throw error;
    }
  }

  // 计算评价总分
  async calculateTotalScore(recordId) {
    const result = await this.get(`
      SELECT SUM(es.score * ed.weight / 100) as total_score
      FROM evaluation_scores es
      JOIN evaluation_dimensions ed ON es.dimension_id = ed.id
      WHERE es.record_id = ?
    `, [recordId]);
    
    return result ? result.total_score : 0;
  }

  // 更新评价记录状态
  async updateEvaluationStatus(recordId, status, totalScore = null) {
    const updateData = {
      status,
      updated_at: new Date().toISOString()
    };
    
    if (status === 'submitted' && totalScore !== null) {
      updateData.total_score = totalScore;
      updateData.submit_time = new Date().toISOString();
    }
    
    await this.run(`
      UPDATE evaluation_records 
      SET status = ?, total_score = ?, submit_time = CASE WHEN ? = 'submitted' THEN ? ELSE submit_time END, updated_at = ?
      WHERE id = ?
    `, [status, totalScore, status, new Date().toISOString(), updateData.updated_at, recordId]);
  }

  // 获取用户统计数据
  async getUserStatistics(userId, periodStart, periodEnd) {
    return await this.get(`
      SELECT * FROM statistics_results
      WHERE user_id = ? AND period_start = ? AND period_end = ?
    `, [userId, periodStart, periodEnd]);
  }

  // 计算并保存统计数据
  async calculateStatistics(userId, periodStart, periodEnd) {
    // 获取该用户的所有已提交评价
    const evaluations = await this.all(`
      SELECT er.*, et.type
      FROM evaluation_records er
      JOIN evaluation_templates et ON er.template_id = et.id
      WHERE er.evaluatee_id = ? AND er.status = 'submitted'
        AND er.submit_time BETWEEN ? AND ?
    `, [userId, periodStart, periodEnd]);
    
    if (evaluations.length === 0) {
      return null;
    }
    
    // 计算各维度平均分
    const dimensionScores = {};
    let totalScore = 0;
    let scoreCount = 0;
    
    for (const evaluation of evaluations) {
      if (evaluation.total_score !== null) {
        totalScore += evaluation.total_score;
        scoreCount++;
      }
    }
    
    const overallScore = scoreCount > 0 ? totalScore / scoreCount : 0;
    
    // 保存统计结果
    await this.run(`
      INSERT OR REPLACE INTO statistics_results 
      (user_id, period_start, period_end, overall_score, dimension_scores, participant_count, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      userId, periodStart, periodEnd, overallScore, 
      JSON.stringify(dimensionScores), evaluations.length, new Date().toISOString()
    ]);
    
    return {
      overallScore,
      participantCount: evaluations.length,
      dimensionScores
    };
  }

  // 检查权限
  async checkPermission(userId, resource, action) {
    const user = await this.get(`
      SELECT r.id as role_id FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE u.id = ?
    `, [userId]);
    
    if (!user) {
      return false;
    }
    
    // 总经理拥有所有权限
    if (user.role_id === 1) {
      return true;
    }
    
    const permission = await this.get(`
      SELECT * FROM permissions
      WHERE role_id = ? AND (resource = ? OR resource = 'all') 
        AND (action = ? OR action = 'all')
    `, [user.role_id, resource, action]);
    
    return !!permission;
  }

  // 获取部门员工列表
  async getDepartmentEmployees(departmentId) {
    return await this.all(`
      SELECT u.*, r.name as role_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      WHERE u.department_id = ? AND u.is_active = 1
      ORDER BY r.level, u.name
    `, [departmentId]);
  }

  // 获取待评价人员列表
  async getEvaluationTargets(evaluatorId) {
    const evaluator = await this.get('SELECT * FROM users WHERE id = ?', [evaluatorId]);
    if (!evaluator) {
      return [];
    }
    
    // 根据评价人角色确定可评价的人员
    let sql = `
      SELECT u.*, r.name as role_name, d.name as department_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      LEFT JOIN departments d ON u.department_id = d.id
      WHERE u.is_active = 1 AND u.id != ?
    `;
    
    const params = [evaluatorId];
    
    // 这里可以根据具体的业务逻辑来限制可评价的人员范围
    // 比如：同级之间、上级评价下级、下级评价上级等
    
    return await this.all(sql, params);
  }
}

export default Database;