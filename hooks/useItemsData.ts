"use client"

import { useQuery } from "@tanstack/react-query"
import { listItems } from "@/lib/api/items"
import { useAccounts } from "@/hooks/useAccounts"
import { useKeywords } from "@/hooks/useKeywords"
import type { ItemFilters } from "@/lib/api/items"

interface UseItemsDataParams {
  filters: ItemFilters
  page: number
  pageSize: number
}

/**
 * 商品管理页 — 数据获取层
 *
 * 组合 accounts、items、keywords 三个查询，
 * 返回派生数据（totalItems、totalPages）。
 * 不包含任何变更操作或 UI 状态。
 */
export function useItemsData({ filters, page, pageSize }: UseItemsDataParams) {
  // 账号列表（用于筛选下拉）—— 全应用共享 ['accounts'] 缓存
  const { accounts: accountsData } = useAccounts()

  // 商品列表
  const { data: listData, isLoading, error, refetch } = useQuery({
    queryKey: ["items", filters, page, pageSize],
    queryFn: () => listItems({ ...filters, page, size: pageSize }),
  })

  const data = listData?.items
  // 近 30 天数据摘要：键为 gid 字符串，缺失表示该商品没有统计行
  const shows = listData?.shows ?? {}
  const totalItems = listData?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))

  // 关键词规则
  const {
    rules: keywordRules,
    isLoading: keywordsLoading,
    error: keywordsError,
    stats: rulesStats,
  } = useKeywords()

  // 计算每个商品的规则数量（ReplyRule 无 gids 字段，暂用空对象；后续 Phase 补充）
  const itemKeywordCounts: Record<string, number> = {}

  return {
    accountsData,
    data,
    shows,
    isLoading,
    error,
    refetch,
    totalItems,
    totalPages,
    keywordRules,
    keywordsLoading,
    keywordsError,
    rulesStats,
    itemKeywordCounts,
  }
}
