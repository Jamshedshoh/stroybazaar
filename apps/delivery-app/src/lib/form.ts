export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
