import { clsx } from "clsx"
import { HTMLAttributes } from "react"

export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("bg-white rounded-xl shadow p-6", className)} {...props}>
      {children}
    </div>
  )
}
