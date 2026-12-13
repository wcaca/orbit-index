# orbit-index 查询（Windows 封装）
# 用法：
#   .\scripts\query.ps1 '信息卡 图形化' -Top 5
#   .\scripts\query.ps1 '卡顿' -Index 'D:\some\index' -Json
#
# 环境变量（可选，用于指定本机路径）：
#   ORBIT_INDEX  索引目录，默认取本包同级 data 目录
#   ORBIT_NODE   node 可执行文件，默认用 PATH 里的 node
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$Query,
  [int]$Top = 5,
  [string]$Index = '',
  [string]$Type = '',
  [string]$Path = '',
  [switch]$Json
)

$ErrorActionPreference = 'Stop'
$node = if ($env:ORBIT_NODE) { $env:ORBIT_NODE } else { 'node' }
if (-not $Index) {
  if ($env:ORBIT_INDEX) { $Index = $env:ORBIT_INDEX }
  else { $Index = Join-Path (Split-Path $PSScriptRoot -Parent) 'data' }
}
$cli = Join-Path $PSScriptRoot '..\src\cli.mjs'
$argvList = @($cli, 'query', $Query, '--index', $Index, '--top', $Top)
if ($Type) { $argvList += @('--type', $Type) }
if ($Path) { $argvList += @('--path', $Path) }
if ($Json) { $argvList += '--json' }
& $node @argvList
exit $LASTEXITCODE
