# The AWS provider is simulated: no account, no credential, nothing created.
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
}

override_resource {
  target = aws_ecr_repository.service
  values = { arn = "arn:aws:ecr:us-east-1:111122223333:repository/charge-service" }
}

override_resource {
  target = aws_ecr_repository.provider
  values = { arn = "arn:aws:ecr:us-east-1:111122223333:repository/fake-provider" }
}

run "the_machine_reads_its_two_secrets_and_its_two_images_and_nothing_else" {
  command = apply

  # Every statement that names a secret or a repository names exactly these.
  assert {
    condition = toset(flatten([
      for s in jsondecode(aws_iam_role_policy.machine.policy).Statement : s.Resource
      if contains(s.Action, "ssm:GetParameters")
      ])) == toset([
      "arn:aws:ssm:us-east-1:111122223333:parameter/charge-service/db-password",
      "arn:aws:ssm:us-east-1:111122223333:parameter/charge-service/operator-api-key",
    ])
    error_message = "the machine reads other parameters than its two"
  }

  assert {
    condition = toset(flatten([
      for s in jsondecode(aws_iam_role_policy.machine.policy).Statement : s.Resource
      if contains(s.Action, "ecr:BatchGetImage")
      ])) == toset([
      "arn:aws:ecr:us-east-1:111122223333:repository/charge-service",
      "arn:aws:ecr:us-east-1:111122223333:repository/fake-provider",
    ])
    error_message = "the machine pulls from other repositories than its two"
  }

  # Only these may apply to anything: the session tunnel and the registry's sign-in have no narrower form.
  assert {
    condition = alltrue([
      for a in flatten([for s in jsondecode(aws_iam_role_policy.machine.policy).Statement : s.Action if contains(flatten([s.Resource]), "*")]) :
      contains([
        "ssm:UpdateInstanceInformation",
        "ssmmessages:CreateControlChannel",
        "ssmmessages:CreateDataChannel",
        "ssmmessages:OpenControlChannel",
        "ssmmessages:OpenDataChannel",
        "ecr:GetAuthorizationToken",
      ], a)
    ])
    error_message = "an action that can be narrowed applies to everything"
  }
}
