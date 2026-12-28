// The Retirement page, a tap deeper in the Wealth tab: what is put away today,
// what pensions and savings could pay in retirement, the pensions behind it and the assumptions it rests on, with
// the birth year asked under the projection while no age is known. All worked
// out by rule on the server; a pension always counts as retirement saving.
// Only a paystub import asks Claude, to read the file, and the owner checks
// every figure it read.

import { useAction } from '../../../api/hooks'
import { LoadingOrError } from '../../../components/ui'
import type { RetirementView } from './fields'
import { AssumptionsCard } from './AssumptionsCard'
import { BirthYearCard } from './BirthYearCard'
import { PaystubCard } from './paystub/PaystubCard'
import { pensionChoices } from './paystub/review'
import { PensionsCard } from './PensionsCard'
import { ProjectionCard } from './ProjectionCard'
import { RetirementAccounts } from './RetirementAccounts'

export function RetirementSection() {
  const view = useAction('project_retirement')
  if (!view.data) return <LoadingOrError error={view.error} />
  const { plan } = view.data
  return (
    <>
      <RetirementAccounts />
      <ProjectionCard view={view.data} />
      {/* The server projects whenever it knows an age, so no projection means
          no usable year: none given, or one saved that is still to come. */}
      {plan.projection === null && <BirthYearCard savedYear={plan.assumptions.birthYear} />}
      <RetirementFacts view={view.data} />
    </>
  )
}

/** What the projection rests on, to add and change: pensions, a paystub and the assumptions. */
export function RetirementFacts({ view }: { view: RetirementView }) {
  return (
    <>
      <PensionsCard view={view} />
      <PaystubCard pensions={pensionChoices(view)} />
      <AssumptionsCard assumptions={view.plan.assumptions} />
    </>
  )
}
