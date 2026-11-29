<script setup lang="ts">
import { Assets } from '@cslug/vue'
import {
  Accordion,
  AccordionItem,
  Alert,
  AppShell,
  Button,
  ConfirmDialog,
  Dialog,
  DropdownMenu,
  MenuItem,
  MenuSeparator,
  NavItem,
  Tab,
  Tabs,
  Toaster,
} from '@cslug/vue-components'
import OverlayIsland from '../components/overlay-island.vue'
import RegisterIsland from '../components/register-island.vue'
</script>

<template>
  <html lang="en">
    <head>
      <title>Overlays</title>
      <Assets entry="driver" />
    </head>
    <body>
      <Dialog title="Invite" description="They get an email.">
        <template #trigger><Button class="open-dialog">Invite</Button></template>
        <p class="dialog-body">Form here</p>
      </Dialog>
      <ConfirmDialog title="Delete?" action="/projects/1" method="delete" confirm="Delete" variant="danger">
        <template #trigger><Button class="open-confirm" variant="danger">Delete</Button></template>
        It cannot be undone.
      </ConfirmDialog>
      <DropdownMenu label="Actions" class="the-menu">
        <MenuItem class="item-edit">Edit</MenuItem>
        <MenuItem class="item-archive">Archive</MenuItem>
        <MenuSeparator />
        <MenuItem class="item-delete" variant="danger">Delete</MenuItem>
      </DropdownMenu>
      <Tabs remember="t">
        <Tab title="Overview"><p class="panel-1">One</p></Tab>
        <Tab title="Activity"><p class="panel-2">Two</p></Tab>
        <Tab title="Settings"><p class="panel-3">Three</p></Tab>
      </Tabs>
      <Accordion>
        <AccordionItem title="First" open>a</AccordionItem>
        <AccordionItem title="Second">b</AccordionItem>
      </Accordion>
      <Alert dismissible class="the-alert">Saved.</Alert>
      <OverlayIsland hydrate="load" />
      <RegisterIsland hydrate="load" />
      <Toaster />
      <AppShell title="Shell">
        <template #nav><NavItem href="/overlays" icon="home">Home</NavItem></template>
        <p>page</p>
      </AppShell>
      <pre id="results"></pre>
    </body>
  </html>
</template>
