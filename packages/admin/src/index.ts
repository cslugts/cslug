/**
 * @cslug/admin: admin panels from your repositories (guide 33). Describe each resource (its fields), list it in
 * `admin(r, '/admin', { resources })`, and get a list with search, sorting and pages, a detail page, create and
 * edit forms with live validation, and deletion, authorized by the resource's policy.
 */
export { Field, type FieldSpec, type FieldType, field, humanize, type Place } from './field'
export { type Ability, type AdminOptions, admin, allowed, formSchema, formValue, toRow } from './panel'
export { defineResource, type Resource, type ResourceOptions, type RowOf } from './resource'
