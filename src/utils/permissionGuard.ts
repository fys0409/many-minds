import { ElMessageBox } from 'element-plus'

/**
 * 切换到「完全访问权限」前的风险确认
 * 注意：不包含「了解更多」链接
 */
export async function confirmFullAccess(): Promise<boolean> {
  const html = [
    '<div style="line-height:1.7;font-size:13px">',
    '<p style="margin:0 0 8px">Agent 将能够在未经您许可的情况下，在这台计算机上的任何位置运行命令、使用互联网，以及创建和编辑文件。这包括但不限于：</p>',
    '<p style="margin:0 0 8px"><b>文件和文件夹</b><br/>读取、创建、修改、上传或删除此计算机上任意位置的文件</p>',
    '<p style="margin:0 0 8px"><b>终端命令</b><br/>运行命令、安装软件和更改系统设置</p>',
    '<p style="margin:0 0 8px"><b>互联网和已连接的应用</b><br/>访问网站、发送数据并使用已启用的插件</p>',
    '<p style="margin:0;color:#e6a23c">这会带来敏感数据丢失或泄露、提示注入等风险。你可以将其关闭。</p>',
    '</div>'
  ].join('')

  try {
    await ElMessageBox.confirm(html, '要开启完整访问权限吗？', {
      dangerouslyUseHTMLString: true,
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning',
      customClass: 'full-access-confirm'
    })
    return true
  } catch {
    return false
  }
}
