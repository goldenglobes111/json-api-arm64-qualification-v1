export type RelationResource = "users" | "posts" | "albums";

export interface ResourceField {
  key: string;
  label: string;
  type: "text" | "number" | "email" | "textarea" | "boolean";
  required?: boolean;
  relation?: RelationResource;
}
