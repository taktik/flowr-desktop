import * as React from 'react'
import { SubmitErrorHandler, SubmitHandler, useForm, Validate } from 'react-hook-form'
import { fieldStyle, LabeledInput, SettingLabel, SettingRow } from './components/LabeledInput'
import type { ConfigProps } from './types'
import { ModifiableConfig, VirtualKeyboardMode } from '../frontend/src/interfaces/flowrStore'
import styled from 'styled-components'
import { colors } from './theme'

const Page = styled('div')`
  min-height: 100vh;
  padding-bottom: 88px;
`

const Header = styled('header')`
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 32px;
  background: ${colors.surface};
  border-bottom: 1px solid ${colors.border};
`

const Logo = styled('div')`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  font-size: 20px;
  font-weight: 700;
  color: #fff;
  background: ${colors.primary};
  border-radius: 10px;
`

const Title = styled('h1')`
  margin: 0;
  font-size: 20px;
  font-weight: 600;
`

const Subtitle = styled('div')`
  font-size: 13px;
  color: ${colors.textMuted};
`

const Content = styled('form')`
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 820px;
  margin: 0 auto;
  padding: 24px 32px;
`

const Card = styled('section')`
  padding: 8px 24px 12px;
  background: ${colors.surface};
  border: 1px solid ${colors.border};
  border-radius: 10px;
`

const CardTitle = styled('h2')`
  margin: 12px 0 4px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${colors.primary};
`

const SubTitle = styled('h3')`
  margin: 16px 0 0;
  font-size: 14px;
  font-weight: 600;
  color: ${colors.textMuted};
`

const Banner = styled('p')`
  margin: 0;
  padding: 12px 16px;
  font-size: 14px;
  color: ${colors.text};
  background: ${colors.errorSoft};
  border: 1px solid ${colors.error};
  border-radius: 8px;
`

const FieldError = styled('span')`
  display: block;
  margin: -6px 0 8px 256px;
  font-size: 12px;
  color: ${colors.error};
`

const Select = styled('select')`
  ${fieldStyle}
`

const Footer = styled('footer')`
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 32px;
  background: ${colors.surface};
  border-top: 1px solid ${colors.border};
`

const ActionButton = styled('button')<{ primary?: boolean }>`
  height: 40px;
  padding: 0 20px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: ${({ primary }) => primary ? '#fff' : colors.text};
  background: ${({ primary }) => primary ? colors.primary : 'transparent'};
  border: 1px solid ${({ primary }) => primary ? colors.primary : colors.border};
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;

  &:hover {
    background: ${({ primary }) => primary ? colors.primaryHover : colors.primarySoft};
    border-color: ${({ primary }) => primary ? colors.primaryHover : colors.primary};
  }
`

const userAgent = navigator.userAgent
const appVersion = /flowr-desktop\/(\S+)/.exec(userAgent)?.[1]
const onValid: SubmitHandler<ModifiableConfig> = (updatedConfig) => {
  ipc.send('setAppConfig', updatedConfig)
}
const close = () => ipc.send('close')
const validateExtUrl: Validate<string, ModifiableConfig> = (value) => {
  try {
    new URL(value)
    return true
  } catch (e) {
    return false
  }
}

export function Config({ config, lastError, isLaunchedUrlCorrect }: ConfigProps): JSX.Element {
  const [ initialError ] = React.useState(lastError)
  const {
    handleSubmit,
    formState: { isDirty },
    register,
    reset,
  } = useForm({
    defaultValues: config,
  })
  const [ urlError, setUrlError ] = React.useState(!isLaunchedUrlCorrect)

  const onError: SubmitErrorHandler<ModifiableConfig> = (e) => {
    if (e.extUrl) {
      setUrlError(true)
    }
  }

  const buttons = isDirty
    ? <>
          <ActionButton type="button" onClick={() => reset(config)}>Reset values</ActionButton>
          <ActionButton type="button" onClick={() => close()}>Exit without saving</ActionButton>
          <ActionButton type="submit" primary>Save and close</ActionButton>
    </>
    : <ActionButton type="button" onClick={() => close()}>Cancel</ActionButton>

  return (
    <Page>
      <Header>
        <Logo>F</Logo>
        <div>
          <Title>FlowR Desktop settings</Title>
          <Subtitle id="userAgent" title={userAgent}>{appVersion ? `Version ${appVersion}` : userAgent}</Subtitle>
        </div>
      </Header>

      <Content onSubmit={handleSubmit(onValid, onError)}>
        {initialError ? (
          <Banner id="lastError">{initialError}</Banner>
        ) : null}

        <Card>
          <CardTitle>Connection</CardTitle>
          <LabeledInput
            label="FlowR URL"
            hint="Address of the FlowR frontend this device opens"
            register={register}
            path="extUrl"
            validate={validateExtUrl}
            invalid={urlError}
          />
          {urlError ? (
            <FieldError>Enter a valid URL, starting with http:// or https://</FieldError>
          ) : null}
          <LabeledInput
            label="FlowR monitoring timer"
            hint="Use 0 to disable"
            register={register}
            path="flowrMonitoringTime"
            type="number"
            min="0"
            max="10000000"
            valueAsNumber
          />
          <LabeledInput
            label="Kiosk mode"
            type="checkbox"
            register={register}
            path="isKiosk"
          />
        </Card>

        <Card>
          <CardTitle>Server addresses</CardTitle>
          <LabeledInput
            label="Ozone API"
            register={register}
            path="flowrConfig.ozoneApi.hostProxy"
          />
          <LabeledInput
            label="FlowR API"
            register={register}
            path="flowrConfig.flowrApi.hostProxy"
          />
          <LabeledInput
            label="Socket API"
            register={register}
            path="flowrConfig.socketApi.host"
          />
          <LabeledInput
            label="Push VOD socket API"
            register={register}
            path="flowrConfig.pushVodSocketApi.host"
          />
          <LabeledInput
            label="Anevia VOD socket API"
            register={register}
            path="flowrConfig.aneviaVodSocketApi.host"
          />
        </Card>

        <Card>
          <CardTitle>Video</CardTitle>
          <LabeledInput
            label="Deinterlacing"
            type="checkbox"
            register={register}
            path="deinterlacing"
          />
        </Card>

        <Card>
          <CardTitle>Applications</CardTitle>
          <SubTitle>Browser</SubTitle>
          <LabeledInput
            label="Clear app data on start"
            type="checkbox"
            register={register}
            path="clearAppDataOnStart"
          />
          <SubTitle>FlowR Phone</SubTitle>
          <LabeledInput
            label="Clear app data on start"
            type="checkbox"
            register={register}
            path="applications.FlowrPhone.clearAppDataOnStart"
          />
          <LabeledInput
            label="Prefix phone numbers with '0'"
            type="checkbox"
            register={register}
            defaultChecked={true}
            path="applications.FlowrPhone.applyExternalPhoneNumberPrefix"
          />
        </Card>

        <Card>
          <CardTitle>Virtual keyboard</CardTitle>
          <LabeledInput
            label="Virtual keyboard"
            type="checkbox"
            register={register}
            path="enableVirtualKeyboard"
          />
          <SettingRow>
            <SettingLabel htmlFor="keyboardMode">Mode</SettingLabel>
            <Select name='Keyboard mode' id='keyboardMode' {...register('virtualKeyboardConfig.mode')}>
              <option value={VirtualKeyboardMode.INTERNAL}>Internal (handled by flowr-desktop)</option>
              <option value={VirtualKeyboardMode.EXTERNAL}>External (handled through http calls)</option>
            </Select>
          </SettingRow>
          <SubTitle>External URLs</SubTitle>
          <LabeledInput
            label="Toggle"
            register={register}
            path="virtualKeyboardConfig.urls.toggle"
          />
          <LabeledInput
            label="Open"
            register={register}
            path="virtualKeyboardConfig.urls.open"
          />
          <LabeledInput
            label="Close"
            register={register}
            path="virtualKeyboardConfig.urls.close"
          />
        </Card>

        <Card>
          <CardTitle>Debug</CardTitle>
          <LabeledInput
            label="Debug mode"
            type="checkbox"
            register={register}
            path="debugMode"
          />
        </Card>

        <Footer>{ buttons }</Footer>
      </Content>
    </Page>
  )
}
