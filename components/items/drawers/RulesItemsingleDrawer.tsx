"use client"

import { useState, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ReplyRule,
  type ReplyRuleCreate,
  createReplyRule,
  updateReplyRule,
  unbindItemRules,
  bindItemRules,
  fetchItemRules,
  fetchBindableRules,
  fetchPredefinedKeywords,
  formatRuleKeyword,
} from "@/lib/api/keywords"
import type { ShopItem } from "@/lib/api/items"
import { LoadingSpinner } from '@/components/ui/feedback/LoadingSpinner'
import { useToast } from '@/components/ui/Toaster'
import { Sheet, BottomSheet } from '@/components/ui/overlay/Sheet'
import { useIsMobile } from "@/hooks/useIsMobile"
import { KeywordRuleForm } from "../parts/KeywordRuleForm"

interface KeywordDrawerProps {
  item: ShopItem
  open: boolean
  onClose: () => void
}

const matchTypeLabels: Record<string, string> = {
  exact: "精确匹配",
  fuzzy: "模糊匹配",
  regex: "正则匹配",
}

export function KeywordDrawer({ item, open, onClose }: KeywordDrawerProps) {
  const queryClient = useQueryClient()
  const { addToast } = useToast()
  const isMobile = useIsMobile()
  const [loading, setLoading] = useState(false)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingRule, setEditingRule] = useState<ReplyRule | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  // 单条规则绑定中的 id（用于按钮 loading / 禁用）
  const [bindingId, setBindingId] = useState<number | null>(null)
  // 规则列表搜索关键字
  const [keywordFilter, setKeywordFilter] = useState("")

  // 预定义关键词标签
  const { data: prefLabels = {} } = useQuery({
    queryKey: ["predefined-keywords"],
    queryFn: fetchPredefinedKeywords,
    staleTime: 5 * 60 * 1000,
  })

  // 获取当前商品关联的规则
  const { data: linkedRules = [], isLoading: linkedLoading } = useQuery({
    queryKey: ["item-rules", String(item.gid)],
    queryFn: () => fetchItemRules(String(item.gid)),
  })

  // 获取全部可绑定规则（后端返回当前用户拥有的全部规则）
  const {
    data: bindableRules = [],
    isLoading: bindableLoading,
    isError: bindableError,
    refetch: refetchBindable,
  } = useQuery({
    queryKey: ["bindable-rules"],
    queryFn: fetchBindableRules,
    enabled: open,
  })

  // 已关联规则 id 集合，用于区分「已关联 / 可绑定」
  const linkedIdSet = useMemo(
    () => new Set(linkedRules.map((rule) => rule.id)),
    [linkedRules]
  )

  // 以 bindable.rules 为主，兜底补上「已关联但不在可绑定列表」中的规则，按 id 去重
  const allRules = useMemo(() => {
    const merged = new Map<number, ReplyRule>()
    linkedRules.forEach((rule) => merged.set(rule.id, rule))
    bindableRules.forEach((rule) => merged.set(rule.id, rule))
    return Array.from(merged.values())
  }, [linkedRules, bindableRules])

  // 关键字过滤：命中关键词展示文案、原始关键词或回复内容
  const filteredRules = useMemo(() => {
    const kw = keywordFilter.trim().toLowerCase()
    if (!kw) return allRules
    return allRules.filter((rule) => {
      const haystack = [
        formatRuleKeyword(rule, prefLabels),
        rule.keyword.join(" "),
        rule.replyContent,
      ].join(" ").toLowerCase()
      return haystack.includes(kw)
    })
  }, [allRules, keywordFilter, prefLabels])

  const linkedFiltered = useMemo(
    () => filteredRules.filter((rule) => linkedIdSet.has(rule.id)),
    [filteredRules, linkedIdSet]
  )
  const unlinkedFiltered = useMemo(
    () => filteredRules.filter((rule) => !linkedIdSet.has(rule.id)),
    [filteredRules, linkedIdSet]
  )

  const listLoading = linkedLoading || bindableLoading

  // 绑定警告：编辑规则时，若已关联多个商品则提示
  const bindingWarning =
    editingRule && editingRule.itemsCount > 0
      ? `此规则已关联 ${editingRule.itemsCount} 个商品，修改将影响所有关联商品`
      : undefined

  // 开始创建新规则
  const handleCreateNew = () => {
    setEditingRule(null)
    setIsDirty(false)
    setShowCreateForm(true)
  }

  // 开始编辑规则
  const handleEditRule = (rule: ReplyRule) => {
    setEditingRule(rule)
    setIsDirty(false)
    setShowCreateForm(true)
  }

  // 保存规则
  const handleSave = async (data: ReplyRuleCreate) => {
    setLoading(true)
    try {
      if (editingRule) {
        await updateReplyRule(editingRule.id, {
          desc: data.desc ?? "",
          keyType: data.keyType,
          keyword: data.keyword,
          matchType: data.matchType,
          replyContent: data.replyContent,
          priority: data.priority,
          enabled: data.enabled,
          fullShop: data.fullShop,
        })
        addToast({ title: "更新成功", description: "规则已更新" })
      } else {
        const savedRule = await createReplyRule({
          desc: data.desc ?? "",
          keyType: data.keyType,
          keyword: data.keyword,
          matchType: data.matchType,
          replyContent: data.replyContent,
          priority: data.priority,
          enabled: data.enabled,
          fullShop: data.fullShop,
        })
        await bindItemRules(String(item.gid), [savedRule.id])
        addToast({ title: "创建成功", description: "规则已创建并关联到此商品" })
      }
      queryClient.invalidateQueries({ queryKey: ["item-rules", String(item.gid)] })
      queryClient.invalidateQueries({ queryKey: ["keywords"] })
      queryClient.invalidateQueries({ queryKey: ["items"] })
      setShowCreateForm(false)
      setEditingRule(null)
      setIsDirty(false)
    } catch (e) {
      addToast({
        title: editingRule ? "更新失败" : "创建失败",
        description: String(e),
        variant: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  // 解除绑定（替代原来的删除规则）
  const handleUnlinkRule = async (rule: ReplyRule) => {
    const keyword = formatRuleKeyword(rule, prefLabels)
    if (!confirm(`确定要解除规则"${keyword}"与此商品的绑定吗？`)) return
    setLoading(true)
    try {
      await unbindItemRules(String(item.gid), [rule.id])
      addToast({ title: "已解除绑定", description: "规则与此商品的关联已取消" })
      queryClient.invalidateQueries({ queryKey: ["item-rules", String(item.gid)] })
      queryClient.invalidateQueries({ queryKey: ["keywords"] })
      queryClient.invalidateQueries({ queryKey: ["items"] })
      setShowCreateForm(false)
      setEditingRule(null)
    } catch (e) {
      addToast({ title: "解除绑定失败", description: String(e), variant: "error" })
    } finally {
      setLoading(false)
    }
  }

  // 绑定一条已有规则到当前商品
  const handleBindRule = async (rule: ReplyRule) => {
    setBindingId(rule.id)
    try {
      await bindItemRules(String(item.gid), [rule.id])
      addToast({
        title: "绑定成功",
        description: `规则"${formatRuleKeyword(rule, prefLabels)}"已关联到此商品`,
      })
      queryClient.invalidateQueries({ queryKey: ["item-rules", String(item.gid)] })
      queryClient.invalidateQueries({ queryKey: ["keywords"] })
      queryClient.invalidateQueries({ queryKey: ["items"] })
    } catch (e) {
      addToast({ title: "绑定失败", description: String(e), variant: "error" })
    } finally {
      setBindingId(null)
    }
  }

  // 单条规则卡片：已关联 → 编辑/解除绑定；未关联 → 绑定
  const renderRuleCard = (rule: ReplyRule) => {
    const linked = linkedIdSet.has(rule.id)
    const binding = bindingId === rule.id
    return (
      <div
        key={rule.id}
        className="border border-gray-200 rounded-xl p-3 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`px-1.5 py-0.5 text-xs rounded-full ${
                  rule.enabled
                    ? "bg-green-100 text-green-700"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {rule.enabled ? "启用" : "禁用"}
              </span>
              <span className="text-sm font-medium text-gray-900">
                {formatRuleKeyword(rule, prefLabels)}
              </span>
              <span className="text-xs text-gray-400">
                {rule.keyType === "predefined" ? "预定义" : matchTypeLabels[rule.matchType] || rule.matchType}
              </span>
              <span className="text-sm font-bold text-gray-900 bg-[linear-gradient(transparent_60%,rgba(16,221,119,0.78)_60%)]">
                { rule.desc || '' }
              </span>
            </div>
            <div className="text-xs text-gray-500 line-clamp-2">
              {rule.replyContent || "(无回复内容)"}
            </div>
          </div>
          <div className="flex items-center gap-2 ml-4 flex-shrink-0">
            <button
              onClick={() => handleEditRule(rule)}
              className="px-3 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            >
              编辑
            </button>
            {linked ? (
              <button
                onClick={() => handleUnlinkRule(rule)}
                disabled={loading || binding}
                className="px-3 py-1 text-xs text-orange-600 hover:bg-orange-50 rounded-lg transition-colors disabled:opacity-50"
              >
                解除绑定
              </button>
            ) : (
              <button
                onClick={() => handleBindRule(rule)}
                disabled={bindingId !== null || loading}
                className="px-3 py-1 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 inline-flex items-center gap-1"
              >
                {binding && <LoadingSpinner size="sm" />}
                {binding ? "绑定中" : "绑定"}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ==== 规则列表视图 ====
  const ruleListView = (
    <>
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="text-sm text-gray-600">
          已关联 <span className="font-semibold text-gray-900">{linkedRules.length}</span>
          <span className="mx-1 text-gray-300">/</span>
          共 {allRules.length} 个规则
        </div>
        <button
          onClick={handleCreateNew}
          className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex-shrink-0"
        >
          + 创建新规则
        </button>
      </div>

      <input
        type="text"
        value={keywordFilter}
        onChange={(e) => setKeywordFilter(e.target.value)}
        placeholder="搜索关键词或回复内容"
        className="w-full mb-3 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
      />

      {bindableError && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
          <span className="text-xs text-red-600">可绑定规则加载失败，仅显示已关联规则</span>
          <button
            onClick={() => refetchBindable()}
            className="text-xs font-medium text-red-700 hover:text-red-900 underline"
          >
            重试
          </button>
        </div>
      )}

      {listLoading ? (
        <div className="flex items-center justify-center py-6">
          <LoadingSpinner size="md" />
        </div>
      ) : filteredRules.length > 0 ? (
        <div className="space-y-4">
          {linkedFiltered.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold text-gray-500 mb-2">
                已关联（{linkedFiltered.length}）
              </h4>
              <div className="space-y-2">
                {linkedFiltered.map(renderRuleCard)}
              </div>
            </section>
          )}

          {unlinkedFiltered.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold text-gray-500 mb-2">
                可绑定规则（{unlinkedFiltered.length}）
              </h4>
              <div className="space-y-2">
                {unlinkedFiltered.map(renderRuleCard)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="text-center py-8 text-gray-400">
          {keywordFilter.trim() ? (
            <p>没有匹配「{keywordFilter.trim()}」的规则</p>
          ) : (
            <>
              <p>暂无关键词规则</p>
              <p className="text-xs mt-1">点击上方按钮创建新规则，或先在规则管理中创建</p>
            </>
          )}
        </div>
      )}
    </>
  )

  const title = "关键词回复"

  // ==== 编辑表单视图 ====
  const editView = (
    <KeywordRuleForm
      rule={editingRule ?? undefined}
      linkedItem={{ title: item.title, price: parseFloat(item.reservePrice) || undefined, gid: String(item.gid) }}
      bindingWarning={bindingWarning}
      onSubmit={handleSave}
      onCancel={() => {
        setShowCreateForm(false)
        setEditingRule(null)
        setIsDirty(false)
      }}
      onDestructiveAction={
        editingRule
          ? { label: "解除绑定", onAction: () => handleUnlinkRule(editingRule) }
          : undefined
      }
      onDirtyChange={setIsDirty}
      showItemCardPanel
    />
  )

  if (isMobile) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title={title}
        heightRatio={0.95}
        closeOnBackdrop={!isDirty}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {!showCreateForm ? (
            ruleListView
          ) : (
            <KeywordRuleForm
              rule={editingRule ?? undefined}
              linkedItem={{ title: item.title, price: parseFloat(item.reservePrice) || undefined, gid: String(item.gid) }}
              bindingWarning={bindingWarning}
              onSubmit={handleSave}
              onCancel={() => {
                setShowCreateForm(false)
                setEditingRule(null)
                setIsDirty(false)
              }}
              onDestructiveAction={
                editingRule
                  ? { label: "解除绑定", onAction: () => handleUnlinkRule(editingRule) }
                  : undefined
              }
              onDirtyChange={setIsDirty}
            />
          )}
        </div>
      </BottomSheet>
    )
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      width="min(66vw, 900px)"
      closeOnBackdrop={!isDirty}
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {!showCreateForm ? ruleListView : editView}
      </div>
    </Sheet>
  )
}
