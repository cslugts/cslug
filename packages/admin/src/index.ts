/**
 * @cslug/admin: admin panels from your repositories (guide 33). Describe each resource (its fields), list it in
 * `admin(r, '/admin', { resources })`, and get a list with search, filters, sorting and pages, a detail page, create
 * and edit forms with live validation, actions, deletion and a global search, authorized by the resource's policy.
 */
export { Action, type ActionContext, type ActionSpec, action } from './actions'
export { displayValue } from './display'
export { Field, type FieldSpec, type FieldType, field, humanize, type Place } from './field'
export { Filter, type FilterKind, type FilterSpec, filter } from './filters'
export {
  type Aggregate,
  type Dashboard,
  dashboard,
  Metric,
  type MetricFormat,
  type MetricResult,
  metric,
} from './metrics'
export { type Ability, type AdminOptions, admin, allowed, formSchema, formValue, toRow } from './panel'
export { defineResource, type Resource, type ResourceOptions, type RowOf } from './resource'
