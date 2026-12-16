import { useId, useRef } from "react";
import DatePickerModule from "react-multi-date-picker";

import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";
import Styles from "../Styles/Employee.module.css";
const DatePicker = DatePickerModule.default ?? DatePickerModule;

function JalaliDateInput({
  name,
  label,
  value,
  onChange,
  required = true,
  error = "",
}) {
  const pickerRef = useRef(null);
  const errorId=useId();

  return (
    <label data-request-field={name} className={Styles.datefield+(error?" "+Styles.invalidField:"")}>
      {label}

      <div className={Styles.dateinputwrap}>
        <DatePicker
          ref={pickerRef}
          name={name}
          value={value}
          onChange={(dateObject) =>
            onChange(dateObject ? dateObject.format("YYYY/MM/DD") : "")
          }
          calendar={persian}
          locale={persian_fa}
          format="YYYY/MM/DD"
          editable={false}
          calendarPosition="bottom-right"
          portal
          zIndex={10001}
          inputClass={Styles.datepickerinput}
          containerClassName={Styles.datepickercontainer}
          placeholder="۱۴۰۵/۰۹/۲۲"
          required={required}
          aria-invalid={!!error}
          aria-describedby={error?errorId:undefined}
        />

        <button
          type="button"
          className={Styles.calendarbutton}
          aria-label={`انتخاب ${label}`}
          onClick={() => pickerRef.current?.openCalendar()}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M8 3v4M16 3v4M4 9h16" />
            <path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
          </svg>
        </button>
      </div>
      {error&&<span id={errorId} role="alert" className={Styles.fieldError}>{error}</span>}
    </label>
  );
}

export default JalaliDateInput;