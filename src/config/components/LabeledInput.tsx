import * as React from 'react'
import type { FieldPath, UseFormRegister, RegisterOptions } from 'react-hook-form'
import styled from 'styled-components'
import { ModifiableConfig } from '../../frontend/src/interfaces/flowrStore'
import { colors } from '../theme'

type TextInputProps<T extends ModifiableConfig, U extends FieldPath<T>> = RegisterOptions<T, U> & {
    type?: string
    label: string
    hint?: string
    invalid?: boolean
    register: UseFormRegister<T>
    path: U
    defaultChecked?: boolean
}

export const SettingRow = styled('div')`
    display: grid;
    grid-template-columns: 240px 1fr;
    align-items: center;
    gap: 16px;
    padding: 12px 0;
    border-top: 1px solid ${colors.border};

    &:first-of-type,
    h2 + &,
    h3 + & {
        border-top: none;
    }
`

export const SettingLabel = styled('label')`
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 14px;
    color: ${colors.text};
`

const Hint = styled('span')`
    font-size: 12px;
    color: ${colors.textMuted};
`

export const fieldStyle = `
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    padding: 0 12px;
    font: inherit;
    font-size: 14px;
    color: ${colors.text};
    background: ${colors.background};
    border: 1px solid ${colors.border};
    border-radius: 6px;
    outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;

    &:hover {
        border-color: ${colors.textMuted};
    }

    &:focus {
        border-color: ${colors.primary};
        box-shadow: 0 0 0 3px ${colors.primarySoft};
    }
`

const TextField = styled('input')<{ invalid?: boolean }>`
    ${fieldStyle}
    ${({ invalid }) => invalid ? `
        border-color: ${colors.error};
        box-shadow: 0 0 0 3px ${colors.errorSoft};
    ` : ''}
`

const Switch = styled('input')`
    appearance: none;
    position: relative;
    width: 40px;
    height: 22px;
    margin: 0;
    background: ${colors.surfaceRaised};
    border-radius: 11px;
    cursor: pointer;
    transition: background 0.15s;

    &::before {
        content: '';
        position: absolute;
        top: 3px;
        left: 3px;
        width: 16px;
        height: 16px;
        background: ${colors.text};
        border-radius: 50%;
        transition: transform 0.15s;
    }

    &:checked {
        background: ${colors.primary};
    }

    &:checked::before {
        transform: translateX(18px);
    }

    &:focus-visible {
        outline: none;
        box-shadow: 0 0 0 3px ${colors.primarySoft};
    }
`

export function LabeledInput<U extends ModifiableConfig, T extends FieldPath<U>>(props: TextInputProps<U, T>): JSX.Element {
    const label = (
        <SettingLabel htmlFor={props.path}>
            {props.label}
            {props.hint ? <Hint>{props.hint}</Hint> : null}
        </SettingLabel>
    )

    if (props.type === 'checkbox') {
        return <SettingRow>
            {label}
            <Switch id={props.path} type="checkbox" {...props.register(props.path, props)} defaultChecked={props.defaultChecked}></Switch>
        </SettingRow>
    }

    return <SettingRow>
        {label}
        <TextField id={props.path} type={props.type ?? 'text'} invalid={props.invalid} {...props.register(props.path, props)}></TextField>
    </SettingRow>
}
