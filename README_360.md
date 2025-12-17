# 360度评价系统数据库设计与实现

## 项目概述

本项目为维修工程部360度评价系统提供了完整的数据库设计、实现和API接口。系统支持多角色权限管理、四种评价模式、数据安全追踪和统计分析功能。

## 数据库设计

### 数据表结构

#### 1. 基础数据表

- **departments**: 部门信息和组织架构
  - id, name, parent_id, manager_id, description, created_at

- **roles**: 角色定义
  - id, name, description, level, created_at

- **users**: 员工信息
  - id, emp_id, name, department_id, position, role_id, password_hash, email, phone, is_active, created_at, updated_at

#### 2. 权限管理表

- **permissions**: 权限矩阵
  - id, role_id, resource, action, created_at

#### 3. 评价系统表

- **evaluation_templates**: 4种评价表配置
  - id, name, description, type, is_active, created_at
  
- **evaluation_dimensions**: 评价维度和权重
  - id, template_id, dimension_name, description, weight, max_score, created_at

- **evaluation_records**: 评价记录
  - id, evaluator_id, evaluatee_id, template_id, status, total_score, start_time, submit_time, is_anonymous, created_at, updated_at

- **evaluation_scores**: 具体评分数据
  - id, record_id, dimension_id, score, comment, created_at

#### 4. 统计与日志表

- **statistics_results**: 最终统计结果缓存
  - id, user_id, period_start, period_end, overall_score, dimension_scores, ranking, participant_count, computed_at, created_at

- **operation_logs**: 操作日志（防篡改追溯）
  - id, user_id, operation_type, table_name, record_id, operation_details, ip_address, user_agent, created_at

- **login_logs**: 登录日志（异常登录记录）
  - id, user_id, emp_id, ip_address, user_agent, login_time, logout_time, is_successful, failure_reason

### 初始化数据

#### 组织架构
- **部门**: 总部、维修工程部、技术部、运营部、质量部
- **角色**: 总经理(1人)、副总经理(2人)、部门经理(15人)、员工(200人)
- **权限**: 基于角色的访问控制(RBAC)

#### 评价模板
1. **自我评价表** (type=1)
   - 工作能力(30%), 工作态度(25%), 团队协作(20%), 学习成长(15%), 创新贡献(10%)

2. **下级评价表** (type=2)
   - 领导能力(35%), 沟通协调(25%), 决策判断(20%), 人才培养(15%), 目标达成(5%)

3. **同事评价表** (type=3)
   - 协作配合(30%), 沟通能力(25%), 专业能力(20%), 工作态度(15%), 可靠性(10%)

4. **上级评价表** (type=4)
   - 执行能力(30%), 工作质量(25%), 责任心(20%), 学习能力(15%), 团队贡献(10%)

## 安装与使用

### 1. 安装依赖

```bash
npm install sqlite3 bcrypt
```

### 2. 初始化数据库

```bash
node database/init-database.mjs
```

这将创建 `database/evaluation_system.db` 文件并初始化所有数据。

### 3. 启动API服务

```bash
node api/evaluation-api.mjs
```

API服务将在 http://localhost:8081 启动。

### 4. 默认登录信息

- **所有用户默认密码**: 123
- **总经理**: 张总 (EMP_ID: CEO001)
- **副总经理**: 李副总 (EMP_ID: VP001), 王副总 (EMP_ID: VP002)
- **部门经理**: 陈经理等15人 (EMP_ID: MGR001-MGR015)
- **员工**: 200名员工 (EMP_ID: EMP001-EMP200)

## API接口

### 认证接口

#### 用户登录
```
POST /api/login
Content-Type: application/json

{
  "empId": "CEO001",
  "password": "123",
  "ipAddress": "127.0.0.1",
  "userAgent": "Mozilla/5.0..."
}
```

### 评价接口

#### 获取用户评价记录
```
GET /api/evaluation/records?status=draft
Headers:
  x-emp-id: CEO001
  x-password: 123
```

#### 创建评价记录
```
POST /api/evaluation/records
Headers:
  x-emp-id: CEO001
  x-password: 123
Content-Type: application/json

{
  "evaluateeId": 2,
  "templateId": 1,
  "isAnonymous": false
}
```

#### 保存评价分数
```
POST /api/evaluation/records/:recordId/scores
Headers:
  x-emp-id: CEO001
  x-password: 123
Content-Type: application/json

{
  "scores": [
    {
      "dimension_id": 1,
      "score": 4,
      "comment": "工作能力强"
    }
  ]
}
```

#### 提交评价记录
```
POST /api/evaluation/records/:recordId/submit
Headers:
  x-emp-id: CEO001
  x-password: 123
```

## 数据库操作类

使用 `database/db-operations.mjs` 中的 Database 类进行数据库操作：

```javascript
import Database from './database/db-operations.mjs';

const db = new Database();

// 连接数据库
await db.connect();

// 用户登录验证
const user = await db.validateUser('CEO001', '123');

// 检查权限
const hasPermission = await db.checkPermission(userId, 'evaluation', 'create');

// 获取评价记录
const records = await db.getEvaluationRecords(userId, 'draft');

// 关闭连接
await db.close();
```

## 特性说明

### 数据完整性
- 使用外键约束确保数据关联性
- 事务支持确保关键操作原子性
- 索引优化查询性能

### 安全性
- 密码使用bcrypt哈希存储
- 登录日志记录所有登录尝试
- 操作日志追踪所有数据变更
- 基于角色的权限控制

### 可扩展性
- 模块化设计便于扩展
- 支持多种评价模板
- 统计结果缓存机制
- 灵活的权限配置

## 文件结构

```
/home/engine/project/
├── database/
│   ├── init-database.mjs          # 数据库初始化脚本
│   ├── db-operations.mjs          # 数据库操作类
│   └── evaluation_system.db       # SQLite数据库文件
├── api/
│   └── evaluation-api.mjs         # API接口服务
└── README_360.md                  # 本文档
```

## 注意事项

1. **数据备份**: 定期备份 `evaluation_system.db` 文件
2. **密码安全**: 生产环境中需要修改所有默认密码
3. **权限配置**: 根据实际需求调整角色权限配置
4. **性能优化**: 大量数据情况下考虑分页查询
5. **日志清理**: 定期清理历史日志数据

## 扩展建议

1. **评价周期管理**: 添加评价周期配置
2. **通知系统**: 集成邮件/短信提醒
3. **报告生成**: 添加PDF报告导出功能
4. **数据导入导出**: 支持Excel格式的数据导入导出
5. **多语言支持**: 国际化界面支持