## Summary / 变更概述

<!-- What does this PR change, and why? / 这个 PR 改了什么，为什么改？ -->

Closes #

## Type of change / 变更类型

- [ ] Bug fix / 缺陷修复
- [ ] New feature / 新功能
- [ ] Refactor / 重构
- [ ] Documentation / 文档
- [ ] Build or tooling / 构建或工具链
- [ ] Platform integration / 平台集成

## Affected area / 影响范围

- [ ] Core vault engine (`src/`)
- [ ] Recall / ranking
- [ ] MCP server or hooks
- [ ] Preact Studio (`ui/`)
- [ ] Plugin bundles (`plugin/`, `scripts/`)
- [ ] Static site (`docs/`)
- [ ] Tests (`test/`)

## How to verify / 验证方式

<!-- Steps, commands or screenshots that show the change works. / 复现与验证的步骤、命令或截图。 -->

```bash
npm run typecheck
npm test
```

## Checklist / 检查清单

- [ ] `npm run typecheck` passes / 通过
- [ ] `npm test` passes / 通过
- [ ] Tests added or updated / 已新增或更新测试
- [ ] User-facing strings added to both `zh-CN` and `en` i18n / 文案已同时加入中英双语
- [ ] Docs updated if behavior or flags changed / 行为或参数变化时已更新文档
- [ ] `LICENSE` and `THIRD-PARTY-NOTICES.md` left intact / 许可与第三方声明保持完整
- [ ] No secrets, tokens or personal memory contents included / 未包含密钥、令牌或个人记忆内容
