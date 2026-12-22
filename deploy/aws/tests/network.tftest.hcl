# The AWS provider is simulated: no account, no credential, nothing created.
mock_provider "aws" {}

run "nothing_reaches_the_machine_from_outside" {
  command = plan

  assert {
    condition     = length(aws_security_group.machine.ingress) == 0
    error_message = "the machine's security group has an inbound rule"
  }
}
