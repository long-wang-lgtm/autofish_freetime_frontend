"use client"

import { Fragment } from "react"
import type { ShopItemDataS } from "@/lib/api/items"
import { fmtNumber } from "@/lib/utils/format"

interface ItemShowStatsCellProps {
  /** undefined = 该商品近 30 天没有统计行 */
  stats: ShopItemDataS | undefined
}

/**
 * 商品列表「数据」列 —— 近 30 天曝光 / 浏览 / 想要 / 支付订单。
 *
 * 单行四个数字，顺序与表头一致；shows 缺失该 gid 时整格显示 `-`（没有统计行
 * 不等同于 0）。数字统一走 fmtNumber，保留千分位。
 */
export function ItemShowStatsCell({ stats }: ItemShowStatsCellProps) {
  if (!stats) {
    return (
      <span className="text-gray-400 dark:text-gray-500" title="暂无近30天数据">
        -
      </span>
    )
  }

  const values = [
    { label: "曝光次数", value: stats.showCount },
    { label: "浏览次数", value: stats.lookCount },
    { label: "想要人数", value: stats.wantCount },
    { label: "支付订单数", value: stats.payOrdCount },
  ]

  return (
    <span className="inline-flex items-center gap-1 text-xs leading-tight tabular-nums whitespace-nowrap">
      {values.map((stat, i) => (
        <Fragment key={stat.label}>
          {i > 0 && <span className="text-gray-300">|</span>}
          <span
            className="text-gray-800"
            title={`${stat.label}：${fmtNumber(stat.value)}`}
          >
            {fmtNumber(stat.value)}
          </span>
        </Fragment>
      ))}
    </span>
  )
}
