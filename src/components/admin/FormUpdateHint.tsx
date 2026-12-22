import { Info } from "lucide-react";
import { Portal } from "@radix-ui/react-tooltip";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { FormDef } from "@/data/admin/forms";

// Display-only explanations of the existing record-sync rules; no business decisions are made here.
const UPDATES: Record<string, string[]> = {
  t1: ["各端新建患者自动生成基本信息草稿；后台也可建档。", "后台提交或更正后，姓名、性别、年龄、联系方式等对应字段回写各端；住址、医保等专设字段保留在后台。"],
  t2: ["社区端完成 AD-8 八题后自动生成筛查记录，每次筛查独立归档。", "后台提交或更正后，完整逐题答案与得分回写社区端；缺题不生成最终得分，转介仍需按转诊流程办理。", "更正历史筛查不覆盖较新的当前得分。"],
  t3: ["医生量表与家庭自评按同一老人、同一天汇总；当天同一量表取最新结果。", "后台提交或更正后，可对应的数值得分回写各端；只填总分不会生成逐题答案，其余结果保留在后台。", "更正历史评估不覆盖较新的当前得分。"],
  t4: ["在后台登记危险因素、管理措施及历次复查结果。", "目前没有对应的各端业务记录，提交及更正内容仅保留在后台。"],
  t5: ["医生端确认方案后自动生成已确认记录，保留历次方案。", "后台方案须审核通过后才回写各端；草稿、待审核及退回方案不下发。", "低、中、高风险对应绿色、黄色、红色；橙色、紫色不映射各端三级风险。无具体训练内容不生成家庭任务，历史更正不覆盖较新的当前方案。"],
  t6: ["训练站每次保存训练后自动生成一条过程记录。", "后台提交或更正后，训练日期、内容、时长、完成情况及人员回写医生端与社区端的对应记录。"],
  t7: ["各端保存随访后生成草稿，须在后台补全随访方式等必填信息后提交。", "后台提交或更正后，随访结果与下次日期回写各端；随访方式等完整原表字段保留在后台。"],
  t8: ["各端发起转诊后生成记录，接收后更新接诊日期与接收状态。", "后台提交或更正后，转诊方向、机构、原因及接收状态回写对应转诊记录；附件保留在后台。", "接收状态与审批状态独立，接收不替代医生审批。"],
  t9: ["在后台维护照护者信息、家庭课程及喘息陪护记录，支持多名照护者。", "目前没有对应的各端业务记录，提交及更正内容仅保留在后台。"],
  t10: ["家庭端保存打卡后自动生成居家作业记录。", "后台提交或更正后，仅匹配当前已确认方案家庭任务的内容才同步打卡；无法匹配的作业仅保留在后台。"],
  t11: ["在后台逐次登记不良事件与应急处置，发生当日登记并复盘。", "目前没有对应的各端业务记录，提交及更正内容仅保留在后台；登记不替代紧急救治。"],
  t12: ["在后台逐次登记家医签约、家庭病床、上门等实际服务。", "目前没有对应的各端业务记录；医保支付仅记次数与金额，不进行收费或结算。"],
  t13: ["每季度在后台登记质量核查，记录符合情况、整改措施与时限。", "不符合项目进入整改清单，登记整改完成后由质控人员复核；不回写各端患者业务。"],
  consent: ["每次签署独立归档，保留签署文本版本与退出记录。", "目前仅在后台登记；签署状态供档案引用，不自动生成各端业务记录。"],
};

export default function FormUpdateHint({ def }: { def: FormDef }) {
  const rules = UPDATES[def.key] ?? ["按当前表单版本填写，历史记录保留填写时的版本。", def.audit ? "提交后须审核生效；没有对应业务的字段仅保留在后台。" : "提交后直接归档；没有对应业务的字段仅保留在后台。"];
  return (
    <TooltipProvider delayDuration={150} disableHoverableContent>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label={`${def.name}更新逻辑`} onClick={e => e.stopPropagation()} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Info className="h-4 w-4" />
          </button>
        </TooltipTrigger>
        <Portal><TooltipContent side="bottom" align="start" className="max-w-sm space-y-2 p-4 text-left font-normal leading-relaxed">
          <p className="font-semibold">更新逻辑</p>
          <ul className="list-disc space-y-2 pl-4">{rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
          <p className="border-t pt-2 text-muted-foreground">草稿可编辑；提交后内容锁定，更正须填写原因并保留原值、人员和时间。草稿不下发到各端。</p>
        </TooltipContent></Portal>
      </Tooltip>
    </TooltipProvider>
  );
}
