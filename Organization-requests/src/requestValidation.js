import { useLayoutEffect, useState } from "react";
import S from "./Styles/Employee.module.css";

export const validTime = (value) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(value || "");

export function useRequestValidation(formRef) {
  const [failure, setFailure] = useState(null);
  useLayoutEffect(() => {
    if (!failure) return;
    const field = formRef.current?.querySelector(
      '[data-request-field="' + failure.field + '"]',
    );
    if (!field) return;
    const target = field.querySelector(
      "input:not([type=hidden]), textarea, select, button",
    );
    target?.focus({ preventScroll: true });
    field.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [failure, formRef]);
  function reject(field, message) {
    setFailure({ field, message });
    return false;
  }
  function clear(field) {
    setFailure((old) => (old && (!field || old.field === field) ? null : old));
  }
  function fieldProps(field) {
    const invalid = failure?.field === field;
    return {
      "data-request-field": field,
      className: invalid ? S.invalidField : undefined,
    };
  }
  function errorFor(field) {
    return failure?.field === field ? failure.message : "";
  }
  return { reject, clear, fieldProps, errorFor };
}
